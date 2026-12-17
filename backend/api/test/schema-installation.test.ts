import { config } from 'dotenv';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { root } from '../src/core/config';
import { installSchema } from '../scripts/schema-install';
import { previousVoucherSchema, upgradeVoucherCodes } from '../scripts/upgrade-voucher-codes';

config({ path: resolve(root, '.env.test.local'), quiet: true });
const configured = process.env.TEST_DATABASE_URL;
(configured ? describe : describe.skip)('Single SQL schema installation', () => {
  const sql = readFileSync(resolve(root, 'database/schema.sql'), 'utf8');
  let maintenance: Client, client: Client, url: URL, name: string;
  beforeEach(async () => {
    name = `halora_test_${randomUUID().replaceAll('-', '')}`;
    url = new URL(configured!); url.pathname = '/postgres';
    maintenance = new Client({ connectionString: url.toString() }); await maintenance.connect();
    await maintenance.query(`CREATE DATABASE "${name}"`);
    url.pathname = '/' + name;
    client = new Client({ connectionString: url.toString() }); await client.connect();
  });
  afterEach(async () => {
    if (client) await client.end();
    if (maintenance) {
      await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1', [name]);
      await maintenance.query(`DROP DATABASE IF EXISTS "${name}"`); await maintenance.end();
    }
  });
  it('installs all tables with only system configuration and keeps counters at zero', async () => {
    expect(await installSchema(client, sql)).toBe(true);
    expect((await client.query('SELECT code FROM roles ORDER BY code')).rows.map(row => row.code)).toEqual(['ACCOUNTANT', 'ADMIN', 'CUSTOMER', 'SALES', 'WAREHOUSE']);
    const business = await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('roles','permissions','role_permissions','business_code_counters','pgmigrations') ORDER BY tablename");
    expect(business.rows.length).toBeGreaterThan(30);
    for (const { tablename } of business.rows) expect((await client.query(`SELECT count(*)::integer AS n FROM "${tablename}"`)).rows[0].n).toBe(0);
    expect((await client.query('SELECT count(*)::integer AS n FROM business_code_counters WHERE last_value<>0')).rows[0].n).toBe(0);
    await client.query("UPDATE business_code_counters SET last_value=42 WHERE prefix='KM'");
    expect(await installSchema(client, sql)).toBe(false);
    expect((await client.query("SELECT last_value FROM business_code_counters WHERE prefix='KM'")).rows[0].last_value).toBe('42');
  });
  it('serializes concurrent initialization and adopts a direct SQL import', async () => {
    const second = new Client({ connectionString: url.toString() }); await second.connect();
    try { expect((await Promise.all([installSchema(client, sql), installSchema(second, sql)])).sort()).toEqual([false, true]); }
    finally { await second.end(); }
    await client.query("UPDATE pgmigrations SET name='schema.sql'");
    expect(await installSchema(client, sql)).toBe(false);
    expect((await client.query('SELECT name FROM pgmigrations')).rows[0].name).toMatch(/^schema\.sql:[a-f0-9]{64}$/);
  });
  it('rejects a changed baseline and an occupied database without altering existing rows', async () => {
    await client.query('CREATE TABLE keep_data (value integer); INSERT INTO keep_data VALUES (7)');
    await expect(installSchema(client, sql)).rejects.toThrow('empty public schema');
    expect((await client.query('SELECT value FROM keep_data')).rows).toEqual([{ value: 7 }]);
    await client.query('DROP TABLE keep_data');
    await installSchema(client, sql);
    await client.query("UPDATE business_code_counters SET last_value=42 WHERE prefix='KM'");
    await expect(installSchema(client, sql + '\n-- changed baseline')).rejects.toThrow('different schema baseline');
    expect((await client.query("SELECT last_value FROM business_code_counters WHERE prefix='KM'")).rows[0].last_value).toBe('42');
  });
  it('rolls back a failed installation completely', async () => {
    await expect(installSchema(client, sql + '\nSELECT * FROM missing_installation_table;')).rejects.toThrow();
    expect((await client.query("SELECT to_regclass('public.accounts') AS table_name")).rows[0].table_name).toBeNull();
    expect(await installSchema(client, sql)).toBe(true);
  });
  it('explicitly upgrades voucher codes without rewriting existing data or counters', async () => {
    await installSchema(client, previousVoucherSchema(sql));
    const promotion = (await client.query("INSERT INTO promotions(name,type,starts_at,ends_at,status) VALUES('Khuyến mãi kiểm thử','VOUCHER',now(),now()+interval '1 day','ACTIVE') RETURNING id")).rows[0];
    const voucher = (await client.query("INSERT INTO vouchers(promotion_id,code,discount_percent,min_order_amount,per_customer_limit,status) VALUES($1,'VC42',10,0,1,'ACTIVE') RETURNING *", [promotion.id])).rows[0];
    await expect(client.query("UPDATE vouchers SET code='BEAUTY01' WHERE id=$1", [voucher.id])).rejects.toMatchObject({code:'23514'});
    expect(await upgradeVoucherCodes(client, sql)).toBe(true);
    expect((await client.query('SELECT * FROM vouchers WHERE id=$1', [voucher.id])).rows[0]).toEqual(voucher);
    expect((await client.query("SELECT last_value FROM business_code_counters WHERE prefix='VC'")).rows[0].last_value).toBe('42');
    await client.query("INSERT INTO vouchers(promotion_id,code,discount_percent,min_order_amount,per_customer_limit,status) VALUES($1,'WELCOME',10,0,1,'ACTIVE')", [promotion.id]);
    expect((await client.query("SELECT halora_code('VC') AS code")).rows[0].code).toBe('VC43');
    expect(await upgradeVoucherCodes(client, sql)).toBe(false);
    expect(await installSchema(client, sql)).toBe(false);
  });
  it('refuses voucher conversion for an unknown baseline or a changed constraint', async () => {
    await installSchema(client, previousVoucherSchema(sql));
    const before = (await client.query('SELECT name FROM pgmigrations')).rows;
    await expect(upgradeVoucherCodes(client, sql, '0'.repeat(64))).rejects.toThrow('baseline differs');
    await client.query('ALTER TABLE vouchers DROP CONSTRAINT vouchers_business_code_format');
    await expect(upgradeVoucherCodes(client, sql)).rejects.toThrow('constraint or counter function differs');
    expect((await client.query('SELECT name FROM pgmigrations')).rows).toEqual(before);
  });
});
