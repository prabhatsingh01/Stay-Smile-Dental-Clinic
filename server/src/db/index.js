import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Values come back as plain strings for DATE/TIME (no timezone shifting) and numbers for NUMERIC/BIGINT.
const PARSERS = {
  1082: (v) => v, // date
  1083: (v) => (v ? v.slice(0, 5) : v), // time -> HH:MM
  1700: (v) => (v === null ? null : Number(v)), // numeric
  20: (v) => (v === null ? null : Number(v)), // int8
};

let driver = null; // { kind, query(text, params), transaction(fn), close() }

async function createPgDriver() {
  const pg = (await import('pg')).default;
  for (const [oid, fn] of Object.entries(PARSERS)) pg.types.setTypeParser(Number(oid), fn);
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    ssl: /sslmode=require/.test(config.databaseUrl) ? { rejectUnauthorized: false } : undefined,
  });
  pool.on('error', (err) => console.error('[db] idle client error', err.message));
  return {
    kind: 'postgres',
    query: (text, params) => pool.query(text, params),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: (t, p) => client.query(t, p) });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
  };
}

async function createPgliteDriver() {
  const { PGlite } = await import('@electric-sql/pglite');
  fs.mkdirSync(config.pgliteDir, { recursive: true });
  const db = new PGlite(config.pgliteDir, { parsers: PARSERS });
  await db.waitReady;
  const wrap = (r) => ({ rows: r.rows, rowCount: r.affectedRows ?? r.rows.length });
  return {
    kind: 'pglite',
    query: async (text, params) => wrap(await db.query(text, params)),
    transaction: (fn) => db.transaction((tx) => fn({ query: async (t, p) => wrap(await tx.query(t, p)) })),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  };
}

export async function initDb() {
  if (driver) return driver;
  driver = config.databaseUrl ? await createPgDriver() : await createPgliteDriver();
  if (driver.kind === 'pglite') {
    console.warn('[db] DATABASE_URL is not set: using the embedded development database in', config.pgliteDir);
  }
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await driver.exec(schema);
  return driver;
}

export const db = {
  query: (text, params = []) => driver.query(text, params),
  one: async (text, params = []) => (await driver.query(text, params)).rows[0] || null,
  many: async (text, params = []) => (await driver.query(text, params)).rows,
  tx: (fn) => driver.transaction(fn),
  get kind() {
    return driver?.kind;
  },
  close: () => driver?.close(),
};
