import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });

const dbName = 'kafeix_test';

export default async function setup(): Promise<void> {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'kafeix',
    password: process.env.DB_PASSWORD ?? 'kafeix',
    allowPublicKeyRetrieval: true,
    multipleStatements: true,
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.query(`USE \`${dbName}\``);
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
        \`filename\` VARCHAR(190) NOT NULL,
        \`applied_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`filename\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [rows] = await connection.query('SELECT `filename` FROM `schema_migrations`');
    const applied = new Set((rows as Array<{ filename: string }>).map((row) => row.filename));

    const migrationsDir = path.resolve(here, '../migrations');
    for (const file of (await fs.readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort()) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      await connection.query(sql);
      await connection.query('INSERT INTO `schema_migrations` (`filename`) VALUES (?)', [file]);
    }
  } finally {
    await connection.end();
  }
}
