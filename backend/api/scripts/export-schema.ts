import { execFileSync } from 'node:child_process';
import { writeFileSync,existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { databaseUrl,root } from '../src/core/config';
const target=new URL(databaseUrl());
const executable=process.env.PG_DUMP_PATH || (process.platform==='win32'&&existsSync('C:/Program Files/PostgreSQL/18/bin/pg_dump.exe')?'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe':'pg_dump');
const args=['--host',target.hostname,'--port',target.port||'5432','--username',decodeURIComponent(target.username),'--dbname',decodeURIComponent(target.pathname.slice(1)),'--no-owner','--no-privileges'];
const options={env:{...process.env,PGPASSWORD:decodeURIComponent(target.password)},encoding:'utf8' as const,maxBuffer:16*1024*1024};
const schema=execFileSync(executable,[...args,'--schema-only'],options);
const access=execFileSync(executable,[...args,'--data-only','--inserts','--table=roles','--table=permissions','--table=role_permissions','--table=business_code_counters'],options)
  .replace(/(INSERT INTO public\.business_code_counters VALUES \('[A-Z]{2,6}', )\d+(\);)/g, '$10$2');
const baseline="\nINSERT INTO public.pgmigrations (id, name, run_on) VALUES (1, 'schema.sql', CURRENT_TIMESTAMP);\nSELECT pg_catalog.setval('public.pgmigrations_id_seq', 1, true);\nSET search_path = public;\n";
const result=(schema+'\n-- System configuration only.\n'+access+baseline).replace(/^\\(?:un)?restrict .*\r?\n/gm,'').replaceAll('\r\n','\n');
writeFileSync(resolve(root,'database/schema.sql'),'-- Halora PostgreSQL 18: single schema source; install into an empty database.\n-- Includes system roles/permissions and zeroed code counters; no accounts or business data.\n-- Use pnpm db:init, or psql --single-transaction --set ON_ERROR_STOP=1 --file database/schema.sql.\n'+result);
console.log('Exported database/schema.sql (structure + system configuration; counters reset in the export only).');
