import { EntitySchema } from 'typeorm';
import type { RoomRecord } from './room';

export interface RoomRow extends RoomRecord {
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * One row per open room. Seats and the game are JSON because the room always reads and writes them whole.
 * Defined as a schema, not with decorators: tsx doesn't emit the type metadata TypeORM's decorators rely on.
 * After changing it, generate a migration (see CLAUDE.md).
 */
export const RoomEntity = new EntitySchema<RoomRow>({
  name: 'Room',
  tableName: 'rooms',
  columns: {
    code: { type: 'char', length: 5, primary: true, primaryKeyConstraintName: 'PK_rooms' },
    playerCount: { name: 'player_count', type: 'smallint' },
    totalHands: { name: 'total_hands', type: 'smallint' },
    /** The host's secret player token. */
    hostId: { name: 'host_id', type: 'char', length: 64, nullable: true },
    /** SeatRecord[], including each player's secret token. */
    seats: { type: 'jsonb' },
    /** The full GameState with every hand. Never sent to a client. */
    game: { type: 'jsonb', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamptz', createDate: true },
    updatedAt: { name: 'updated_at', type: 'timestamptz', updateDate: true },
  },
});
