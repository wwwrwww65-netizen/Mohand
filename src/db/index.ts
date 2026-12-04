import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionString(): string | undefined {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.NETLIFY_DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim();
  return url || undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getConnectionString() || process.env.SQL_HOST?.trim());
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = getConnectionString();
    const explicitNoSsl = process.env.SQL_SSL === 'false';
    const useSsl =
      !explicitNoSsl &&
      (process.env.SQL_SSL === 'true' ||
        process.env.PGSSLMODE === 'require' ||
        Boolean(
          connectionString &&
            /sslmode=require|neon\.tech|supabase\.co|pooler\.supabase\.com/i.test(connectionString),
        ));

    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: process.env.NETLIFY ? 5 : 10,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : undefined,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
