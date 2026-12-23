import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const source = await readFile('.env.example', 'utf8');
const db = randomBytes(18).toString('hex'), storage = randomBytes(18).toString('hex');
const env = source.replaceAll('REPLACE_JWT_SECRET', randomBytes(32).toString('hex'))
  .replaceAll('REPLACE_DB_PASSWORD', db).replaceAll('REPLACE_S3_SECRET', storage);
try { await writeFile('.env', env, { flag: 'wx', mode: 0o600 }); console.log('Created project .env with random local credentials.'); }
catch (error) { if (error.code === 'EEXIST') console.log('Existing .env preserved.'); else throw error; }
