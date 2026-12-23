import { Inject, UseInterceptors } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from '@nestjs/websockets';
import { schemas, tokenSchema, type ClientEvents, type Requests, type RoomView, type ServerEvents } from '@whist/shared/protocol';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import type { z } from 'zod';
import { AckInterceptor } from './ack.interceptor';
import { RoomError, type Room } from './room';
import { RoomsService } from './rooms.service';
import { ZodPipe } from './zod.pipe';

interface ClientData {
  /** The browser tab's secret token. */
  playerId: string;
  room: Room | null;
}
type Client = Socket<ClientEvents, ServerEvents, DefaultEventsMap, ClientData>;

/** SubscribeMessage that only accepts events from the protocol. */
const On = (event: keyof Requests) => SubscribeMessage(event);
type Payload<K extends keyof typeof schemas> = z.output<(typeof schemas)[K]>;

@WebSocketGateway({ maxHttpBufferSize: 10_000 })
@UseInterceptors(AckInterceptor)
export class RoomsGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer()
  private server!: Server<ClientEvents, ServerEvents, DefaultEventsMap, ClientData>;

  constructor(@Inject(RoomsService) private rooms: RoomsService) {}

  afterInit(server: Server<ClientEvents, ServerEvents, DefaultEventsMap, ClientData>) {
    this.rooms.useSender(this.send);
    server.use((socket, next) => {
      const token = tokenSchema.safeParse(socket.handshake.auth.token);
      if (!token.success) return next(new Error('invalid'));
      socket.data = { playerId: token.data, room: null };
      next();
    });
  }

  handleDisconnect(client: Client) {
    client.data.room?.disconnect(client.data.playerId, client.id);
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
    this.roomOf(client).updateSettings(client.data.playerId, body.playerCount, body.totalHands);
  }

  @On('room:start')
  start(@ConnectedSocket() client: Client) {
    this.roomOf(client).start(client.data.playerId);
  }

  @On('room:lobby')
  lobby(@ConnectedSocket() client: Client) {
    this.roomOf(client).backToLobby(client.data.playerId);
  }

  @On('room:leave')
  leave(@ConnectedSocket() client: Client) {
    const room = this.roomOf(client);
    client.data.room = null;
    room.leave(client.data.playerId);
  }

  @On('game:action')
  action(@ConnectedSocket() client: Client, @MessageBody(new ZodPipe(schemas.action)) body: Payload<'action'>) {
    this.roomOf(client).act(client.data.playerId, body);
  }

  @On('game:next')
  nextHand(@ConnectedSocket() client: Client) {
    this.roomOf(client).nextHand(client.data.playerId);
  }

  private send = (connectionId: string, view: RoomView) => {
    this.server.to(connectionId).emit('room:state', view);
  };

  private roomOf(client: Client): Room {
    if (!client.data.room) throw new RoomError('notInRoom');
    return client.data.room;
  }

  private enter(client: Client, nickname: string, getRoom: () => Room) {
    // Nest runs handlers a moment after the message arrives. A client that has gone by then must not take a seat.
    if (!client.connected) throw new RoomError('notInRoom');
    const { playerId, room: previous } = client.data;
    const room = getRoom();
    room.join(playerId, nickname, client.id);
    if (previous && previous !== room) previous.disconnect(playerId, client.id);
    client.data.room = room;
    return { code: room.code };
  }
}
