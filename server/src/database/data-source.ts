// The connection the TypeORM command line uses: npm run db:migrate, db:revert, db:show and db:generate.
import { DataSource } from 'typeorm';
import { databaseOptions } from './options';

export default new DataSource(databaseOptions());
