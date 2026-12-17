import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { databaseUrl, root } from '../src/core/config';

const checksum = (sql: string) => createHash('sha256').update(sql.replaceAll('\r\n','\n')).digest('hex');
const addition = /-- BEGIN account permission overrides\n[\s\S]*?-- END account permission overrides\n\n/;
export function previousAccessSchema(source: string): string {
  const sql = source.replaceAll('\r\n','\n');
  if (!addition.test(sql)) throw new Error('Account access DDL is missing from schema.sql.');
  return sql.replace(addition,'');
}

// Explicit additive conversion. Normal startup never upgrades an existing database.
export async function upgradeAccountAccess(client: Client, source: string, reviewedBaseline?: string): Promise<boolean> {
  const sql = source.replaceAll('\r\n','\n');
  const previous = previousAccessSchema(sql), marker = `schema.sql:${checksum(sql)}`;
  const from = reviewedBaseline ?? checksum(previous);
  if (!/^[a-f0-9]{64}$/.test(from)) throw new Error('Expected a reviewed SHA-256 baseline.');
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='10s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('halora-schema-install',0))");
    const rows = (await client.query('SELECT id,name FROM public.pgmigrations ORDER BY id FOR UPDATE')).rows;
    const existing = (await client.query("SELECT to_regclass('public.account_permission_overrides') AS present")).rows[0].present;
    if (rows.length === 1 && rows[0].name === marker && existing) { await client.query('COMMIT'); return false; }
    if (rows.length !== 1 || rows[0].name !== `schema.sql:${from}` || existing) throw new Error('Database baseline differs or access table already exists; review before conversion. No data was changed.');
    await client.query(sql.match(addition)![0]);
    await client.query('UPDATE public.pgmigrations SET name=$1 WHERE id=$2',[marker,rows[0].id]);
    await client.query('COMMIT');
    return true;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--from-baseline')) throw new Error('Usage: db:upgrade-account-access [--from-baseline <reviewed SHA-256>]');
    const client = new Client({ connectionString: databaseUrl() }); await client.connect();
    try {
      const changed = await upgradeAccountAccess(client,readFileSync(resolve(root,'database/schema.sql'),'utf8'),args[1]);
      console.log(changed ? 'Account access enabled; accounts, passwords, roles, business data and counters preserved.' : 'Account access is already enabled; data unchanged.');
    } finally { await client.end(); }
  })().catch(error => { console.error(error instanceof Error ? error.message : 'Account access conversion failed'); process.exitCode = 1; });
}
