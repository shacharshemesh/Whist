import { randomInt } from 'node:crypto';
import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { PlayerCount } from '@whist/shared/game/types';
import { ClientError } from '../common/client-error';
import { Room, type RoomDeps, type RoomRecord, type Timings } from './room';
import { PointsService } from '../users/points.service';
import { RoomStore } from './room.store';

export const TIMINGS = Symbol('TIMINGS');

/** No 0/O or 1/I, which are easy to confuse when read aloud. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 1000;

/**
 * All open rooms. The database keeps every room, so games carry on after a restart. The rooms are also
 * kept here while the server runs, with what can't be saved: their socket connections and timers.
 */
@Injectable()
export class RoomsService implements OnModuleInit, OnApplicationShutdown {
  private rooms = new Map<string, Room>();
  private send: RoomDeps['send'] = () => {};

  constructor(
    @Inject(TIMINGS) private timings: Timings,
    @Inject(RoomStore) private store: RoomStore,
    @Inject(PointsService) private points: PointsService,
  ) {}

  /** Runs before the server accepts connections, so every saved room is back before anyone rejoins. */
  async onModuleInit() {
    const records = await this.store.loadAll();
    for (const record of records) this.add(record.code, (deps, onClosed) => Room.restore(record, deps, onClosed));
    if (records.length) new Logger('Rooms').log(`Restored ${records.length} room(s) from the database`);
  }

  /** The gateway hands over how to reach a connection once its socket server exists. */
  useSender(send: RoomDeps['send']) {
    this.send = send;
  }

  create(playerCount: PlayerCount): Room {
    if (this.rooms.size >= MAX_ROOMS) throw new ClientError('serverFull');
    let code: string;
    do {
      code = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    return this.add(code, (deps, onClosed) => new Room(code, playerCount, deps, onClosed));
  }

  get(code: string): Room {
    const room = this.rooms.get(code);
    if (!room) throw new ClientError('roomNotFound');
    return room;
  }

  /**
   * Runs after the sockets have closed, so no disconnect can start a new timer. The rooms stay in the
   * database; this only stops their timers and waits for the last writes.
   */
  async onApplicationShutdown() {
    for (const room of this.rooms.values()) room.suspend();
    await this.store.flush();
  }

  private add(code: string, make: (deps: RoomDeps, onClosed: () => void) => Room): Room {
    const deps: RoomDeps = {
      timings: this.timings,
      send: (connectionId, view) => this.send(connectionId, view),
      save: (record: RoomRecord) => this.store.save(record),
      award: (gameId, awards) => this.points.award(gameId, awards),
    };
    const room = make(deps, () => {
      this.rooms.delete(code);
      this.store.delete(code);
    });
    // A restored room that nobody can return to closes as soon as it is made.
    if (!room.closed) this.rooms.set(code, room);
    return room;
  }
}
