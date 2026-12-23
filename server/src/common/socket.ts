import { SubscribeMessage, type GatewayMetadata } from '@nestjs/websockets';
import type { ClientEvents, Requests, schemas, ServerEvents } from '@whist/shared/protocol';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import type { z } from 'zod';
import type { Room } from '../rooms/room';
import type { SignedInUser } from '../users/users.service';

export interface ClientData {
  /** The browser tab's secret token. */
  playerId: string;
  /** The account, for a signed-in player. */
  user: SignedInUser | null;
  /** The session token this socket signed in with, so signing out can end it. */
  session: string | null;
  room: Room | null;
}

export type Client = Socket<ClientEvents, ServerEvents, DefaultEventsMap, ClientData>;
export type SocketServer = Server<ClientEvents, ServerEvents, DefaultEventsMap, ClientData>;

/** Every gateway shares one Socket.IO server, so they must all ask for the same options. */
export const GATEWAY_OPTIONS: GatewayMetadata = { maxHttpBufferSize: 10_000 };

/** SubscribeMessage that only accepts events from the protocol. */
export const On = (event: keyof Requests) => SubscribeMessage(event);
export type Payload<K extends keyof typeof schemas> = z.output<(typeof schemas)[K]>;
