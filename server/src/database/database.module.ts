import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { databaseOptions } from './options';

export const DATABASE_OPTIONS = Symbol('DATABASE_OPTIONS');

/** Connects and applies any pending migrations. */
async function connect(options: DataSourceOptions): Promise<DataSource> {
  const db = new DataSource(options);
  try {
    await db.initialize();
  } catch (error) {
    const { host, port, database, username } = options as { host?: string; port?: number; database?: string; username?: string };
    throw new Error(
      `Couldn't open database "${database}" at ${host}:${port} as ${username}. Check the DB_ settings in .env (see .env.example).`,
      { cause: error },
    );
  }
  return db;
}

/**
 * The one database connection, for every module. Nest stops global modules last, so the connection closes
 * only after the other modules have written their last changes in their own shutdown hooks.
 */
@Global()
@Module({
  providers: [
    { provide: DATABASE_OPTIONS, useFactory: () => databaseOptions() },
    { provide: DataSource, useFactory: connect, inject: [DATABASE_OPTIONS] },
  ],
  exports: [DataSource],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DataSource) private db: DataSource) {}

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
