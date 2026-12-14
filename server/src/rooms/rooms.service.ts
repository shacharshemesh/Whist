import { randomInt } from 'node:crypto';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { PlayerCount } from '@whist/shared/game/types';
import { Room, RoomError, type RoomDeps, type Timings } from './room';

export const TIMINGS = Symbol('TIMINGS');

/** No 0/O or 1/I, which are easy to confuse when read aloud. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 1000;

/** All open rooms, kept in memory. */
@Injectable()
export class RoomsService implements OnApplicationShutdown {
  private rooms = new Map<string, Room>();

  constructor(@Inject(TIMINGS) private timings: Timings) {}

  create(playerCount: PlayerCount, send: RoomDeps['send']): Room {
    if (this.rooms.size >= MAX_ROOMS) throw new RoomError('serverFull');
    let code: string;
    do {
      code = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room(code, playerCount, { timings: this.timings, send }, () => this.rooms.delete(code));
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): Room {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('roomNotFound');
    return room;
  }

  /** Runs after the sockets have closed, so no disconnect can start a new timer. */
  onApplicationShutdown() {
    for (const room of [...this.rooms.values()]) room.close();
  }
}
