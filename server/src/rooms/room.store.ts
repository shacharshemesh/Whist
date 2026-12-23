import { Logger } from '@nestjs/common';
import { DataSource, type DataSourceOptions } from 'typeorm';
import type { RoomRecord } from './room';
import { RoomEntity } from './room.entity';

export const DATABASE_OPTIONS = Symbol('DATABASE_OPTIONS');

/**
 * Saves rooms to the database. Writes run in the background so a move never waits for the database.
 * Each room has at most one write running; changes that arrive meanwhile are merged into the next write,
 * so the row always ends with the latest state, in order.
 */
export class RoomStore {
  private readonly logger = new Logger('RoomStore');
  /** The write running for each room. */
  private running = new Map<string, Promise<void>>();
  /** The latest state still to write for each room; null deletes the row. */
  private waiting = new Map<string, RoomRecord | null>();

  private constructor(private db: DataSource) {}

  /** Connects and applies any pending migrations. */
  static async connect(options: DataSourceOptions): Promise<RoomStore> {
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
    return new RoomStore(db);
  }

  async loadAll(): Promise<RoomRecord[]> {
    const rows = await this.db.getRepository(RoomEntity).find();
    return rows.map(({ code, playerCount, totalHands, hostId, seats, game }) => ({
      code,
      playerCount,
      totalHands,
      hostId,
      seats,
      game,
    }));
  }

  save(record: RoomRecord) {
    this.queue(record.code, record);
  }

  delete(code: string) {
    this.queue(code, null);
  }

  /** Waits for every write, then disconnects. */
  async close() {
    while (this.running.size) await Promise.all(this.running.values());
    await this.db.destroy();
  }

  private queue(code: string, record: RoomRecord | null) {
    this.waiting.set(code, record);
    if (this.running.has(code)) return;
    this.running.set(code, this.drain(code));
  }

  private async drain(code: string) {
    // Let the change that started this write finish first, so it is written together with any that follow.
    await Promise.resolve();
    while (this.waiting.has(code)) {
      const record = this.waiting.get(code)!;
      this.waiting.delete(code);
      try {
        const rooms = this.db.getRepository(RoomEntity);
        if (record) await rooms.upsert({ ...record, updatedAt: new Date() }, ['code']);
        else await rooms.delete({ code });
      } catch (error) {
        this.logger.error(`Couldn't save room ${code}`, error instanceof Error ? error.stack : error);
      }
    }
    this.running.delete(code);
  }
}
