import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { UserView } from '@whist/shared/protocol';
import { DataSource, MoreThan, QueryFailedError } from 'typeorm';
import { ClientError } from '../common/client-error';
import type { GoogleProfile } from './google';
import { PointsService } from './points.service';
import { DECOY_HASH, hashPassword, verifyPassword } from './password';
import { SessionEntity, UserEntity, type UserRow } from './user.entity';

const SESSION_DAYS = 30;

/** Who is behind a socket, once signed in. */
export interface SignedInUser {
  id: string;
  name: string;
  email: string | null;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isUniqueViolation = (error: unknown) =>
  error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DataSource) private db: DataSource,
    @Inject(PointsService) private points: PointsService,
  ) {}

  private get users() {
    return this.db.getRepository(UserEntity);
  }

  private get sessions() {
    return this.db.getRepository(SessionEntity);
  }

  async register(name: string, email: string, password: string): Promise<SignedInUser> {
    const user: UserRow = { id: randomUUID(), name, email, passwordHash: await hashPassword(password), googleId: null };
    try {
      await this.users.insert(user);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ClientError('emailTaken');
      throw error;
    }
    return toSignedIn(user);
  }

  async login(email: string, password: string): Promise<SignedInUser> {
    const user = await this.users.findOneBy({ email });
    const ok = await verifyPassword(password, user?.passwordHash ?? DECOY_HASH);
    if (!user?.passwordHash || !ok) throw new ClientError('badCredentials');
    return toSignedIn(user);
  }

  /**
   * The account for a Google sign-in: the one already linked to it, else the one with the same email if
   * Google has verified that email (which links them), else a new account.
   */
  async signInWithGoogle(profile: GoogleProfile): Promise<SignedInUser> {
    const linked = await this.users.findOneBy({ googleId: profile.googleId });
    if (linked) return toSignedIn(linked);
    const email = profile.emailVerified ? profile.email : null;
    if (email) {
      const existing = await this.users.findOneBy({ email });
      if (existing) {
        await this.users.update({ id: existing.id }, { googleId: profile.googleId });
        return toSignedIn(existing);
      }
    }
    const user: UserRow = {
      id: randomUUID(),
      name: [...(profile.name?.trim() || email?.split('@')[0] || 'Player')].slice(0, 20).join(''),
      email,
      passwordHash: null,
      googleId: profile.googleId,
    };
    try {
      await this.users.insert(user);
    } catch (error) {
      // Two sign-ins for the same new Google account at once: the other one created it.
      if (isUniqueViolation(error)) return this.signInWithGoogle(profile);
      throw error;
    }
    return toSignedIn(user);
  }

  /** A new session token for the browser. Only its hash is stored. */
  async startSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await this.sessions.insert({ tokenHash: hashToken(token), userId, expiresAt });
    // A good moment to forget sessions that have run out.
    await this.sessions.createQueryBuilder().delete().where('expires_at < now()').execute();
    return token;
  }

  /** The user a session token belongs to, or null if it is unknown or has run out. */
  async userForSession(token: unknown): Promise<SignedInUser | null> {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
    const session = await this.sessions.findOne({
      where: { tokenHash: hashToken(token), expiresAt: MoreThan(new Date()) },
      relations: { user: true },
    });
    return session?.user ? toSignedIn(session.user) : null;
  }

  async endSession(token: string) {
    await this.sessions.delete({ tokenHash: hashToken(token) });
  }

  async view(user: SignedInUser): Promise<UserView> {
    return { name: user.name, email: user.email, ...(await this.points.totals(user.id)) };
  }
}

const toSignedIn = ({ id, name, email }: UserRow): SignedInUser => ({ id, name, email });
