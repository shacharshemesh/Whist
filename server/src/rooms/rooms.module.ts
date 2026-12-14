import { Module } from '@nestjs/common';
import { DEFAULT_TIMINGS } from './room';
import { RoomsGateway } from './rooms.gateway';
import { RoomsService, TIMINGS } from './rooms.service';

@Module({ providers: [RoomsGateway, RoomsService, { provide: TIMINGS, useValue: DEFAULT_TIMINGS }] })
export class RoomsModule {}
