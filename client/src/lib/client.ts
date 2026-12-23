import { io, type Socket } from 'socket.io-client';
import type { Requests, Result, RoomView } from '@whist/shared/protocol';
import { createStored } from './stored';

export const nicknameStore = createStored('Whist.nickname', { remember: true });
const tokenStore = createStored('Whist.token');

/** The secret that lets this tab return to its seat after a refresh. */
function getToken() {
  const saved = tokenStore.get();
  if (/^[0-9a-f]{64}$/.test(saved)) return saved;
  // crypto.randomUUID is missing on plain http, which is how friends on a local network connect.
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  tokenStore.set(token);
  return token;
}

let socket: Socket | undefined;

export function getSocket() {
  socket ??= io({ autoConnect: false, auth: (done) => done({ token: getToken() }) });
  if (!socket.active) socket.connect();
  return socket;
}

export async function request<E extends keyof Requests>(
  event: E,
  payload: Requests[E][0],
): Promise<Result<Requests[E][1]> | { ok: false; error: 'offline' }> {
  try {
    return await getSocket().timeout(8000).emitWithAck(event, payload);
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export type RequestError = Extract<Awaited<ReturnType<typeof request>>, { ok: false }>['error'];

/** Sends a request from the room screen, which shows any error. */
export type Send = <E extends keyof Requests>(event: E, payload: Requests[E][0]) => Promise<void>;

/** Joins a room and keeps it joined across reconnects. Returns a cleanup function. */
export function watchRoom(
  code: string,
  nickname: string,
  on: { state: (room: RoomView) => void; online: (online: boolean) => void; error: (error: RequestError) => void },
) {
  const connection = getSocket();
  let active = true;
  const join = async () => {
    const result = await request('room:join', { code, nickname });
    if (!active) return;
    if (result.ok) on.online(true);
    else on.error(result.error);
  };
  const drop = () => on.online(false);
  connection.on('connect', join);
  connection.on('disconnect', drop);
  connection.on('room:state', on.state);
  if (connection.connected) void join();
  return () => {
    active = false;
    connection.off('connect', join);
    connection.off('disconnect', drop);
    connection.off('room:state', on.state);
    connection.disconnect();
  };
}
