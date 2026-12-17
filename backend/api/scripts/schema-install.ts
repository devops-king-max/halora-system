import { createHash } from 'node:crypto';
import type { Client } from 'pg';

// This installs a baseline once. Changing the file never resets an existing database.
export async function installSchema(client: Client, sql: string): Promise<boolean> {
  const checksum = createHash('sha256').update(sql.replaceAll('\r\n', '\n')).digest('hex');
  const marker = `schema.sql:${checksum}`;
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('halora-schema-install', 0))");
    const existing = await client.query("SELECT to_regclass('public.pgmigrations') AS baseline");
    if (existing.rows[0].baseline) {
      const rows = (await client.query('SELECT id, name FROM public.pgmigrations ORDER BY id')).rows;
      if (rows.length !== 1 || !['schema.sql', marker].includes(rows[0].name)) {
        throw new Error('Database uses a different schema baseline. Back up and review the schema change; no data was changed.');
      }
      // A direct psql import has a bare marker; record its source checksum on first run.
      if (rows[0].name === 'schema.sql') await client.query('UPDATE public.pgmigrations SET name=$1 WHERE id=$2', [marker, rows[0].id]);
      await client.query('COMMIT');
      return false;
    }
    const objects = await client.query(`SELECT EXISTS (
      SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace
      UNION ALL SELECT 1 FROM pg_type WHERE typnamespace='public'::regnamespace AND typtype IN ('d','e')
      UNION ALL SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
    ) AS occupied`);
    if (objects.rows[0].occupied) throw new Error('Schema installation requires an empty public schema; no data was changed.');
    await client.query(sql);
    const saved = await client.query("UPDATE public.pgmigrations SET name=$1 WHERE name='schema.sql' RETURNING id", [marker]);
    if (saved.rowCount !== 1) throw new Error('schema.sql must contain exactly one installation baseline.');
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
