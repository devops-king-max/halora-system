import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { databaseUrl, root } from '../src/core/config';
import { installSchema } from './schema-install';
async function main(){
  const client = new Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    const installed = await installSchema(client, readFileSync(resolve(root, 'database/schema.sql'), 'utf8'));
    console.log(installed ? 'Database initialized from database/schema.sql.' : 'Database schema is already initialized; data unchanged.');
  } finally { await client.end(); }
}
main().catch(error=>{console.error(error instanceof Error?error.message:'Schema installation failed');process.exitCode=1;});
