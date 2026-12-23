import { Inject, UseInterceptors } from '@nestjs/common';
import { ConnectedSocket, MessageBody, WebSocketGateway } from '@nestjs/websockets';
import { schemas, type AuthState, type SignedIn } from '@whist/shared/protocol';
import { AckInterceptor } from '../common/ack.interceptor';
import { ClientError } from '../common/client-error';
import { GATEWAY_OPTIONS, On, type Client, type Payload } from '../common/socket';
import { ZodPipe } from '../common/zod.pipe';
import { AttemptLimiter } from './attempts';
import { GOOGLE_VERIFIER, type GoogleVerifier } from './google';
import { UsersService, type SignedInUser } from './users.service';

/** Creating accounts, signing in and out. The socket stays signed in until it disconnects or signs out. */
@WebSocketGateway(GATEWAY_OPTIONS)
@UseInterceptors(AckInterceptor)
export class AuthGateway {
  /** Per address, to slow down password guessing: 10 failed sign-ins every 15 minutes. */
  private failedLogins = new AttemptLimiter(10, 15 * 60_000);
  /** Per address, to slow down mass sign-ups: 10 new accounts an hour. */
  private registrations = new AttemptLimiter(10, 60 * 60_000);

  constructor(
    @Inject(UsersService) private users: UsersService,
    @Inject(GOOGLE_VERIFIER) private google: GoogleVerifier,
  ) {}

  @On('auth:session')
  async session(@ConnectedSocket() client: Client): Promise<AuthState> {
    return { user: client.data.user && (await this.users.view(client.data.user)), googleClientId: this.google.clientId };
  }

  @On('auth:register')
  async register(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.register)) body: Payload<'register'>) {
    this.limit(client, this.registrations);
    this.registrations.record(client.handshake.address);
    return this.signIn(client, await this.users.register(body.name, body.email, body.password));
  }

  @On('auth:login')
  async login(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.login)) body: Payload<'login'>) {
    this.limit(client, this.failedLogins);
    try {
      return await this.signIn(client, await this.users.login(body.email, body.password));
    } catch (error) {
      if (error instanceof ClientError) this.failedLogins.record(client.handshake.address);
      throw error;
    }
  }

  @On('auth:google')
  async signInWithGoogle(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.google)) body: Payload<'google'>) {
    this.limit(client, this.failedLogins);
    const profile = await this.google.verify(body.credential);
    if (!profile) {
      this.failedLogins.record(client.handshake.address);
      throw new ClientError('googleFailed');
    }
    return this.signIn(client, await this.users.signInWithGoogle(profile));
  }

  @On('auth:logout')
  async logout(@ConnectedSocket() client: Client) {
    if (client.data.session) await this.users.endSession(client.data.session);
    client.data.user = null;
    client.data.session = null;
  }

  private limit(client: Client, limiter: AttemptLimiter) {
    if (!limiter.allowed(client.handshake.address)) throw new ClientError('tooManyAttempts');
  }

  private async signIn(client: Client, user: SignedInUser): Promise<SignedIn> {
    if (client.data.session) await this.users.endSession(client.data.session);
    const session = await this.users.startSession(user.id);
    client.data.user = user;
    client.data.session = session;
    return { session, user: await this.users.view(user) };
  }
}
