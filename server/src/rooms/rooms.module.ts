import { Module } from '@nestjs/common';
import type { DataSourceOptions } from 'typeorm';
import { databaseOptions } from '../database/options';
import { DEFAULT_TIMINGS } from './room';
import { DATABASE_OPTIONS, RoomStore } from './room.store';
import { RoomsGateway } from './rooms.gateway';
import { RoomsService, TIMINGS } from './rooms.service';

@Module({
  providers: [
    RoomsGateway,
    RoomsService,
    { provide: TIMINGS, useValue: DEFAULT_TIMINGS },
    { provide: DATABASE_OPTIONS, useFactory: () => databaseOptions() },
    // The store owns its connection, so it can finish its writes before disconnecting at shutdown.
    { provide: RoomStore, useFactory: (options: DataSourceOptions) => RoomStore.connect(options), inject: [DATABASE_OPTIONS] },
  ],
})
export class RoomsModule {}
