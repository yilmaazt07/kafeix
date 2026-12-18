import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, '../../migrations');

export async function runMigrations(): Promise<void> {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    allowPublicKeyRetrieval: true,
    multipleStatements: true,
  });

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
        \`filename\` VARCHAR(190) NOT NULL,
        \`applied_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`filename\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [rows] = await connection.query('SELECT `filename` FROM `schema_migrations`');
    const applied = new Set((rows as Array<{ filename: string }>).map((row) => row.filename));

    const files = (await fs.readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`• ${file} — zaten uygulanmış`);
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      await connection.beginTransaction();
      try {
        await connection.query(sql);
        await connection.query('INSERT INTO `schema_migrations` (`filename`) VALUES (?)', [file]);
        await connection.commit();
        console.log(`✓ ${file} — uygulandı`);
      } catch (error) {
        await connection.rollback();
        throw new Error(`${file} uygulanamadı: ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    await connection.end();
  }
}

runMigrations().catch((error: unknown) => {
  console.error('Migration hatası:', error);
  process.exitCode = 1;
});
