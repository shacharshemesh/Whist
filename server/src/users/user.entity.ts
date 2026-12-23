import { EntitySchema } from 'typeorm';

export interface UserRow {
  id: string;
  /** Lowercase. Unique among accounts that have one. */
  email: string | null;
  name: string;
  /** See password.ts. Null for an account that only signs in with Google. */
  passwordHash: string | null;
  /** Google's id for the account the user signs in with, if any. */
  googleId: string | null;
  createdAt?: Date;
}

export interface SessionRow {
  /** SHA-256 of the session token. The token itself is only ever in the player's browser. */
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  createdAt?: Date;
  user?: UserRow;
}

/** After changing these, generate a migration (see CLAUDE.md). */
export const UserEntity = new EntitySchema<UserRow>({
  name: 'User',
  tableName: 'users',
  columns: {
    id: { type: 'uuid', primary: true, primaryKeyConstraintName: 'PK_users' },
    email: { type: 'varchar', length: 254, nullable: true },
    name: { type: 'varchar', length: 20 },
    passwordHash: { name: 'password_hash', type: 'varchar', length: 200, nullable: true },
    googleId: { name: 'google_id', type: 'varchar', length: 255, nullable: true },
    createdAt: { name: 'created_at', type: 'timestamptz', createDate: true },
  },
  uniques: [
    { name: 'UQ_users_email', columns: ['email'] },
    { name: 'UQ_users_google', columns: ['googleId'] },
  ],
});

export const SessionEntity = new EntitySchema<SessionRow>({
  name: 'Session',
  tableName: 'sessions',
  columns: {
    tokenHash: { name: 'token_hash', type: 'char', length: 64, primary: true, primaryKeyConstraintName: 'PK_sessions' },
    userId: { name: 'user_id', type: 'uuid' },
    expiresAt: { name: 'expires_at', type: 'timestamptz' },
    createdAt: { name: 'created_at', type: 'timestamptz', createDate: true },
  },
  relations: {
    // Deleting an account signs it out everywhere.
    user: {
      type: 'many-to-one',
      target: 'User',
      joinColumn: { name: 'user_id', foreignKeyConstraintName: 'FK_sessions_user' },
      onDelete: 'CASCADE',
    },
  },
  indices: [{ name: 'IDX_sessions_user', columns: ['userId'] }],
});
