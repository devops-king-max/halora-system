import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { databaseUrl, root } from '../src/core/config';

const oldConstraint = "CONSTRAINT vouchers_business_code_format CHECK ((code ~ '^VC[0-9]{2,}$'::text))";
const newConstraint = 'CONSTRAINT vouchers_code_length CHECK ((length(btrim(code)) BETWEEN 1 AND 255))';
const guard = ` -- Custom voucher codes do not participate in the sequential VC counter.
 IF TG_ARGV[1]='VC' THEN
  IF (to_jsonb(NEW)->>TG_ARGV[0]) !~ '^VC[0-9]{2,}$' THEN RETURN NEW; END IF;
  IF substring(to_jsonb(NEW)->>TG_ARGV[0] from '([0-9]+)$')::numeric >= 9223372036854775807 THEN RETURN NEW; END IF;
 END IF;
`;
const checksum = (sql: string) => createHash('sha256').update(sql.replaceAll('\r\n', '\n')).digest('hex');

// An explicit, narrow conversion. Normal startup still only installs the baseline once.
export function previousVoucherSchema(source: string): string {
  const sql = source.replaceAll('\r\n', '\n');
  if (!sql.includes(newConstraint) || !sql.includes(guard)) throw new Error('Voucher schema conversion source is missing.');
  return sql.replace(newConstraint, () => oldConstraint).replace(guard, '');
}

export async function upgradeVoucherCodes(client: Client, source: string, reviewedBaseline?: string): Promise<boolean> {
  const sql = source.replaceAll('\r\n', '\n');
  const previous = previousVoucherSchema(sql);
  const marker = `schema.sql:${checksum(sql)}`;
  const from = reviewedBaseline ?? checksum(previous);
  if (!/^[a-f0-9]{64}$/.test(from)) throw new Error('Expected a reviewed SHA-256 baseline.');
  const extract = (text: string) => {
    const match = text.match(/CREATE FUNCTION public\.halora_track_code\(\) RETURNS trigger[\s\S]*?AS \$_\$\n([\s\S]*?)\nEND \$_\$;/);
    if (!match) throw new Error('Code tracking function is missing.');
    return { ddl: match[0], body: `${match[1]}\nEND ` };
  };
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='10s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('halora-schema-install', 0))");
    const rows = (await client.query('SELECT id,name FROM public.pgmigrations ORDER BY id FOR UPDATE')).rows;
    if (rows.length === 1 && rows[0].name === marker) { await client.query('COMMIT'); return false; }
    if (rows.length !== 1 || rows[0].name !== `schema.sql:${from}`) throw new Error('Database baseline differs; review it before conversion. No data was changed.');
    await client.query('LOCK TABLE public.vouchers IN ACCESS EXCLUSIVE MODE');
    const constraint = (await client.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.vouchers'::regclass AND conname='vouchers_business_code_format'")).rows[0];
    const fn = (await client.query("SELECT prosrc FROM pg_proc WHERE oid='public.halora_track_code()'::regprocedure")).rows[0];
    if (!constraint || constraint.definition !== "CHECK ((code ~ '^VC[0-9]{2,}$'::text))" || fn?.prosrc.replaceAll('\r\n', '\n').trim() !== extract(previous).body.trim()) {
      throw new Error('Voucher constraint or counter function differs from the expected previous schema. No data was changed.');
    }
    await client.query(`ALTER TABLE public.vouchers DROP CONSTRAINT vouchers_business_code_format, ADD ${newConstraint}`);
    await client.query(extract(sql).ddl.replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'));
    await client.query('UPDATE public.pgmigrations SET name=$1 WHERE id=$2', [marker, rows[0].id]);
    await client.query('COMMIT');
    return true;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--from-baseline')) throw new Error('Usage: db:upgrade-voucher-codes [--from-baseline <reviewed SHA-256>]');
    const client = new Client({connectionString: databaseUrl()}); await client.connect();
    try {
      const changed = await upgradeVoucherCodes(client, readFileSync(resolve(root, 'database/schema.sql'), 'utf8'), args[1]);
      console.log(changed ? 'Custom voucher codes enabled; existing data, codes and counters preserved.' : 'Custom voucher codes are already enabled; data unchanged.');
    } finally { await client.end(); }
  })().catch(error => { console.error(error instanceof Error ? error.message : 'Voucher schema conversion failed'); process.exitCode = 1; });
}
