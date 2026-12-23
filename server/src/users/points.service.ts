import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PointsEntity, type PointsReason } from './points.entity';

export interface Award {
  userId: string;
  points: number;
  reason: PointsReason;
}

export const LEAVE_PENALTY = -10;

/** Every signed-in player's running total of points, across all their games. */
@Injectable()
export class PointsService implements OnApplicationShutdown {
  private readonly logger = new Logger('Points');
  private writes = new Set<Promise<void>>();

  constructor(@Inject(DataSource) private db: DataSource) {}

  /** Records points in the background. A game already counted for a player and reason is skipped. */
  award(gameId: string, awards: Award[]) {
    if (!awards.length) return;
    const write = this.db
      .createQueryBuilder()
      .insert()
      .into(PointsEntity)
      .values(awards.map((award) => ({ gameId, ...award })))
      .orIgnore()
      .execute()
      .then(
        () => undefined,
        (error: unknown) => this.logger.error(`Couldn't record points for game ${gameId}`, error instanceof Error ? error.stack : error),
      )
      .finally(() => this.writes.delete(write));
    this.writes.add(write);
  }

  async totals(userId: string): Promise<{ points: number; gamesPlayed: number }> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(points), 0)::int AS points, COUNT(*) FILTER (WHERE reason = 'game')::int AS "gamesPlayed"
       FROM points WHERE user_id = $1`,
      [userId],
    );
    return row;
  }

  /** Waits for the last points to be written. The database connection closes after this. */
  async onApplicationShutdown() {
    while (this.writes.size) await Promise.all(this.writes);
  }
}
