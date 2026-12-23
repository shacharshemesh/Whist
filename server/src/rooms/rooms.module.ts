import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { DEFAULT_TIMINGS } from './room';
import { RoomStore } from './room.store';
import { RoomsGateway } from './rooms.gateway';
import { RoomsService, TIMINGS } from './rooms.service';

@Module({
  imports: [UsersModule],
  providers: [RoomsGateway, RoomsService, RoomStore, { provide: TIMINGS, useValue: DEFAULT_TIMINGS }],
})
export class RoomsModule {}
