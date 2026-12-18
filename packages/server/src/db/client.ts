import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { config } from '../config.js';
import * as schema from './schema.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.name,
  // Yerel geliştirmede TLS kullanılmadığı için caching_sha2 anahtar alışverişine izin verilir.
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  multipleStatements: false,
});

export const db = drizzle(pool, { schema, mode: 'default' });

export async function databaseStatus(): Promise<'up' | 'down'> {
  try {
    await pool.query('SELECT 1');
    return 'up';
  } catch {
    return 'down';
  }
}
