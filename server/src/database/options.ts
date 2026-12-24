import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DataSourceOptions } from 'typeorm';
import { RoomEntity } from '../rooms/room.entity';
import { PointsEntity } from '../users/points.entity';
import { SessionEntity, UserEntity } from '../users/user.entity';
import { CreateRooms1798042154228 } from './migrations/1798042154228-CreateRooms';
import { CreateUsers1798045032529 } from './migrations/1798045032529-CreateUsers';
import { AddGoogleSignIn1798045308405 } from './migrations/1798045308405-AddGoogleSignIn';
import { AddPoints1798045526043 } from './migrations/1798045526043-AddPoints';
import { RemoveGoogleSignIn1798120926233 } from './migrations/1798120926233-RemoveGoogleSignIn';

// Settings come from the environment, or from .env in the project root (see .env.example).
// Variables already set in the environment win over the file.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Every migration, oldest first. A generated migration must be added here. */
const migrations = [
  CreateRooms1798042154228,
  CreateUsers1798045032529,
  AddGoogleSignIn1798045308405,
  AddPoints1798045526043,
  RemoveGoogleSignIn1798120926233,
];

export function databaseOptions(database = process.env.DB_NAME ?? 'whist'): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD,
    database,
    entities: [RoomEntity, UserEntity, SessionEntity, PointsEntity],
    migrations,
    // The server brings the database up to date when it starts. The schema only ever changes through migrations.
    migrationsRun: true,
    synchronize: false,
  };
}
