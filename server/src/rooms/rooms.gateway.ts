import { Inject, Logger, UseInterceptors } from '@nestjs/common';
import { ConnectedSocket, MessageBody, WebSocketGateway, WebSocketServer, type OnGatewayDisconnect, type OnGatewayInit } from '@nestjs/websockets';
import { schemas, tokenSchema, type RoomView } from '@whist/shared/protocol';
import { AckInterceptor } from '../common/ack.interceptor';
import { ClientError } from '../common/client-error';
import { GATEWAY_OPTIONS, On, type Client, type Payload, type SocketServer } from '../common/socket';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from '../users/users.service';
import type { Player, Room } from './room';
import { RoomsService } from './rooms.service';

const who = (client: Client): Player => ({ playerId: client.data.playerId, userId: client.data.user?.id ?? null });

@WebSocketGateway(GATEWAY_OPTIONS)
@UseInterceptors(AckInterceptor)
export class RoomsGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer()
  private server!: SocketServer;

  constructor(
    @Inject(RoomsService) private rooms: RoomsService,
    @Inject(UsersService) private users: UsersService,
  ) {}

  afterInit(server: SocketServer) {
    this.rooms.useSender(this.send);
    // Every socket says which browser tab it is, and may bring a session to be signed in.
    server.use(async (socket, next) => {
      const token = tokenSchema.safeParse(socket.handshake.auth.token);
      if (!token.success) return next(new Error('invalid'));
      const session: unknown = socket.handshake.auth.session;
      let user = null;
      try {
        user = await this.users.userForSession(session);
      } catch (error) {
        // Without the database nobody can be signed in, but guests can still play.
        new Logger('Sessions').error(error);
      }
      socket.data = { playerId: token.data, user, session: user ? (session as string) : null, room: null };
      next();
    });
  }

  handleDisconnect(client: Client) {
    client.data.room?.disconnect(client.id);
  }

  @On('room:create')
  create(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.create)) body: Payload<'create'>) {
    return this.enter(client, body.nickname, () => this.rooms.create(body.playerCount));
  }

  @On('room:join')
  join(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.join)) body: Payload<'join'>) {
    return this.enter(client, body.nickname, () => this.rooms.get(body.code));
  }

  @On('room:settings')
  settings(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.settings)) body: Payload<'settings'>) {
    this.roomOf(client).updateSettings(who(client), body.playerCount, body.totalHands);
  }

  @On('room:start')
  start(@ConnectedSocket() client: Client) {
    this.roomOf(client).start(who(client));
  }

  @On('room:lobby')
  lobby(@ConnectedSocket() client: Client) {
    this.roomOf(client).backToLobby(who(client));
  }

  @On('room:leave')
  leave(@ConnectedSocket() client: Client) {
    const room = this.roomOf(client);
    client.data.room = null;
    room.leave(who(client));
  }

  @On('game:action')
  action(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.action)) body: Payload<'action'>) {
    this.roomOf(client).act(who(client), body);
  }

  @On('game:next')
  nextHand(@ConnectedSocket() client: Client) {
    this.roomOf(client).nextHand(who(client));
  }

  private send = (connectionId: string, view: RoomView) => {
    this.server.to(connectionId).emit('room:state', view);
  };

  private roomOf(client: Client): Room {
    if (!client.data.room) throw new ClientError('notInRoom');
    return client.data.room;
  }

  private enter(client: Client, nickname: string, getRoom: () => Room) {
    // Nest runs handlers a moment after the message arrives. A client that has gone by then must not take a seat.
    if (!client.connected) throw new ClientError('notInRoom');
    const previous = client.data.room;
    const room = getRoom();
    // A signed-in player always plays under their account's name.
    room.join(who(client), client.data.user?.name ?? nickname, client.id);
    if (previous && previous !== room) previous.disconnect(client.id);
    client.data.room = room;
    return { code: room.code };
  }
}
