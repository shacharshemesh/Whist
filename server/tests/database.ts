import { DataSource } from 'typeorm';
import { databaseOptions } from '../src/database/options';

const name = process.env.DB_TEST_NAME ?? 'whist_test';
if (name === (process.env.DB_NAME ?? 'whist')) throw new Error('DB_TEST_NAME must differ from DB_NAME: the tests empty it.');

/** The tests' own database, so they never touch real rooms. */
export const testDatabaseOptions = databaseOptions(name);

/** Creates the test database if it is missing and applies the migrations. Returns a connection for checks. */
export async function openTestDatabase(): Promise<DataSource> {
  const admin = new DataSource({ ...databaseOptions('postgres'), entities: [], migrations: [], migrationsRun: false });
  await admin.initialize();
  const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!found.length) await admin.query(`CREATE DATABASE "${name}"`);
  await admin.destroy();
  const db = new DataSource(testDatabaseOptions);
  await db.initialize();
  return db;
}
