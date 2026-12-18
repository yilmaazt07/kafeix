import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env') });

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    globalSetup: './tests/globalSetup.ts',
    env: {
      NODE_ENV: 'test',
      DB_NAME: 'kafeix_test',
      JWT_SECRET: 'test-secret-en-az-16-karakter',
      ALLOW_SEED: 'false',
      DB_PORT: process.env.DB_PORT ?? '3306',
    },
    pool: 'forks',
    maxWorkers: 1,
    minWorkers: 1,
  },
});
