import { z } from 'zod';
import type { Card, GameView, PlayerCount } from './game/types';

export const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/);
const nickname = z.string().trim().min(1).max(20);
const playerCount = z.union([z.literal(3), z.literal(4)]);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const card = z.custom<Card>((value) => typeof value === 'string' && /^[CDHS]([2-9]|1[0-4])$/.test(value));

export const schemas = {
  create: z.object({ nickname, playerCount }),
  join: z.object({
    nickname,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z2-9]{5}$/),
  }),
  settings: z.object({ playerCount, totalHands: z.number().int() }),
  register: z.object({ name: nickname, email, password: z.string().min(8).max(200) }),
  login: z.object({ email, password: z.string().min(1).max(200) }),
  google: z.object({ credential: z.string().min(1).max(8000) }),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('pass') }),
    z.object({ type: z.literal('bidTrump'), count: z.number().int(), suit: z.enum(['C', 'D', 'H', 'S']) }),
    z.object({ type: z.literal('contract'), count: z.number().int() }),
    z.object({ type: z.literal('play'), card }),
  ]),
};

export type ErrorCode =
  | 'invalid'
  | 'roomNotFound'
  | 'roomFull'
  | 'gameInProgress'
  | 'notInRoom'
  | 'notHost'
  | 'tooManyPlayers'
  | 'illegalAction'
  | 'serverFull'
  | 'serverError'
  | 'emailTaken'
  | 'badCredentials'
  | 'tooManyAttempts'
  | 'googleFailed';

export type Result<T = null> = { ok: true; data: T } | { ok: false; error: ErrorCode };
export type Ack<T = null> = (result: Result<T>) => void;

export interface SeatView {
  nickname: string | null;
  kind: 'human' | 'bot';
  connected: boolean;
  /** A bot is currently playing this seat's cards. */
  botControlled: boolean;
  isHost: boolean;
}

export interface RoomView {
  code: string;
  status: 'lobby' | 'playing';
  playerCount: PlayerCount;
  totalHands: number;
  seats: SeatView[];
  yourSeat: number;
  game: GameView | null;
}

/** The signed-in player, as they see themselves. */
export interface UserView {
  name: string;
  email: string | null;
  /** Total over every finished game, less 10 for each game left before the end. */
  points: number;
  gamesPlayed: number;
}

export interface AuthState {
  /** Null for a guest. */
  user: UserView | null;
  /** Google's OAuth client id for the sign-in button, or null when Google sign-in isn't set up. */
  googleClientId: string | null;
}

export interface SignedIn {
  /** Secret that keeps this browser signed in. Sent when connecting; never shown to other players. */
  session: string;
  user: UserView;
}

/** Client to server: payload and the data returned in the acknowledgement. */
export interface Requests {
  'room:create': [z.input<typeof schemas.create>, { code: string }];
  'room:join': [z.input<typeof schemas.join>, { code: string }];
  'room:settings': [z.input<typeof schemas.settings>, null];
  'room:start': [null, null];
  'room:lobby': [null, null];
  'room:leave': [null, null];
  'game:action': [z.input<typeof schemas.action>, null];
  'game:next': [null, null];
  'auth:session': [null, AuthState];
  'auth:register': [z.input<typeof schemas.register>, SignedIn];
  'auth:login': [z.input<typeof schemas.login>, SignedIn];
  'auth:google': [z.input<typeof schemas.google>, SignedIn];
  'auth:logout': [null, null];
}

export type ClientEvents = {
  [E in keyof Requests]: (payload: Requests[E][0], ack: Ack<Requests[E][1]>) => void;
};

export interface ServerEvents {
  'room:state': (room: RoomView) => void;
}
