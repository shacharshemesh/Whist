import { EntitySchema } from 'typeorm';
import type { UserRow } from './user.entity';

export type PointsReason = 'game' | 'left';

/**
 * One row per change to a player's total: their score in a finished game, or the penalty for leaving one.
 * The key makes each game count once per player and reason, however often it is reported.
 */
export interface PointsRow {
  gameId: string;
  userId: string;
  reason: PointsReason;
  points: number;
  createdAt?: Date;
  user?: UserRow;
}

/** After changing it, generate a migration (see CLAUDE.md). */
export const PointsEntity = new EntitySchema<PointsRow>({
  name: 'Points',
  tableName: 'points',
  columns: {
    gameId: { name: 'game_id', type: 'uuid', primary: true, primaryKeyConstraintName: 'PK_points' },
    userId: { name: 'user_id', type: 'uuid', primary: true, primaryKeyConstraintName: 'PK_points' },
    reason: { type: 'varchar', length: 10, primary: true, primaryKeyConstraintName: 'PK_points' },
    points: { type: 'integer' },
    createdAt: { name: 'created_at', type: 'timestamptz', createDate: true },
  },
  relations: {
    user: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'user_id', foreignKeyConstraintName: 'FK_points_user' },
      onDelete: 'CASCADE',
    },
  },
  indices: [{ name: 'IDX_points_user', columns: ['userId'] }],
});
