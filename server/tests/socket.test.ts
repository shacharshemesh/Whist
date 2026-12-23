import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io as connect, type Socket } from 'socket.io-client';
import type { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseBotAction } from '@whist/shared/game/bot';
import { AppModule } from '../src/app.module';
import { DATABASE_OPTIONS } from '../src/database/database.module';
import { TIMINGS } from '../src/rooms/rooms.service';
import { GOOGLE_VERIFIER, type GoogleVerifier } from '../src/users/google';
import type { Requests, Result, RoomView } from '@whist/shared/protocol';
import { openTestDatabase, testDatabaseOptions } from './database';

/** Stands in for Google: a credential "google:<id>:<email>:<verified>" is genuine, anything else isn't. */
const fakeGoogle: GoogleVerifier = {
  clientId: 'test-client-id',
  async verify(credential) {
    const [kind, googleId, email, verified] = credential.split(':');
    if (kind !== 'google') return null;
    return { googleId, email, emailVerified: verified === 'yes', name: 'Gal from Google' };
  },
};

const timings = { botMove: 0, trickPause: 0, handPause: 5, grace: 60, lobbyGrace: 60, emptyRoom: 1000 };
let app: INestApplication;
let url: string;
let clients: Client[] = [];
/** The test database, to check what the server saved. */
let db: DataSource;

async function startServer() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TIMINGS)
    .useValue(timings)
    .overrideProvider(DATABASE_OPTIONS)
    .useValue(testDatabaseOptions)
    .overrideProvider(GOOGLE_VERIFIER)
    .useValue(fakeGoogle)
    .compile();
  app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
}

beforeAll(async () => {
  db = await openTestDatabase();
});

afterAll(() => db.destroy());

beforeEach(async () => {
  // Each test starts without rooms, or the server would restore the previous test's rooms.
  await db.query('TRUNCATE rooms, users, sessions, points');
  await startServer();
});

afterEach(async () => {
  clients.forEach((c) => c.socket.disconnect());
  clients = [];
  await app.close();
});

const savedRoom = async (code: string) => (await db.query('SELECT * FROM rooms WHERE code = $1', [code]))[0];

class Client {
  socket: Socket;
  states: RoomView[] = [];
  constructor(
    readonly name: string,
    readonly token = randomBytes(32).toString('hex'),
    session?: string,
  ) {
    this.socket = connect(url, { auth: { token, session }, transports: ['websocket'], forceNew: true });
    this.socket.on('room:state', (state: RoomView) => this.states.push(state));
    clients.push(this);
  }
  get room() {
    return this.states.at(-1)!;
  }
  send<E extends keyof Requests>(event: E, payload: unknown = null): Promise<Result<Requests[E][1]>> {
    return this.socket.emitWithAck(event, payload);
  }
  async create(playerCount = 4) {
    const result = await this.send('room:create', { nickname: this.name, playerCount });
    if (!result.ok) throw new Error(result.error);
    return result.data.code;
  }
  join(code: string) {
    return this.send('room:join', { nickname: this.name, code });
  }
  /** Plays this client's turns with the bot's choices. */
  autoplay() {
    const move = (room: RoomView) => {
      // A move still waiting for its answer when the test disconnects is dropped, which is fine.
      if (room.game?.legal) this.send('game:action', chooseBotAction(room.game)).catch(() => {});
    };
    this.socket.on('room:state', move);
    if (this.states.length) move(this.room);
  }
}

const waitFor = (check: () => boolean) =>
  vi.waitFor(() => expect(check()).toBe(true), { timeout: 20_000, interval: 5 });

it.each([3, 4])('two humans and bots finish a %i-player game without seeing other hands', async (players) => {
  const [a, b] = [new Client('Dana'), new Client('Omer')];
  const code = await a.create(players);
  expect(await b.join(code.toLowerCase())).toMatchObject({ ok: true });
  expect(await b.send('room:start')).toEqual({ ok: false, error: 'notHost' });
  expect(await a.send('room:start')).toMatchObject({ ok: true });
  a.autoplay();
  b.autoplay();
  await waitFor(() => a.room.game?.phase === 'gameOver' && b.room.game?.phase === 'gameOver');

  for (const { game } of [...a.states, ...b.states]) {
    if (!game) continue;
    // Every card in the payload must be the player's own or already on the table.
    const known = new Set([...game.hand, ...game.trick.map((p) => p.card), ...(game.lastTrick?.cards ?? []).map((p) => p.card)]);
    for (const card of JSON.stringify(game).match(/"[CDHS]\d+"/g) ?? []) {
      expect(known).toContain(JSON.parse(card));
    }
  }
  for (const state of a.states) {
    const json = JSON.stringify(state);
    expect(json).not.toContain(a.token);
    expect(json).not.toContain(b.token);
  }

  expect(a.room.game!.history).toHaveLength(players);
  expect(b.room.game!.scores).toEqual(a.room.game!.scores);

  expect(await a.send('room:lobby')).toMatchObject({ ok: true });
  await waitFor(() => b.room.status === 'lobby' && b.room.seats.length === 2);
  await a.send('room:start');
  await waitFor(() => b.room.game?.handNumber === 1);
  expect(a.states.find((s, i) => s.game && a.states[i - 1]?.status === 'lobby')!.game!.scores).toEqual(Array(players).fill(0));
});

it('rejects illegal, out of turn and malformed messages', async () => {
  const [a, b] = [new Client('Dana'), new Client('Omer')];
  const code = await a.create();
  await b.join(code);
  await a.send('room:start');
  await waitFor(() => !!a.room.game?.legal || !!b.room.game?.legal);
  const [active, waiting] = a.room.game?.legal ? [a, b] : [b, a];
  const illegal = { ok: false, error: 'illegalAction' };
  const invalid = { ok: false, error: 'invalid' };
  expect(await waiting.send('game:action', { type: 'pass' })).toEqual(illegal);
  expect(await active.send('game:action', { type: 'bidTrump', count: 2, suit: 'S' })).toEqual(illegal);
  expect(await active.send('game:action', { type: 'play', card: active.room.game!.hand[0] })).toEqual(illegal);
  expect(await active.send('game:action', { type: 'play', card: 'X99' })).toEqual(invalid);
  expect(await active.send('game:action', null)).toEqual(invalid);
  expect(await active.send('game:action', { type: 'pass' })).toMatchObject({ ok: true });
  expect(await new Client('Late').join(code)).toEqual({ ok: false, error: 'gameInProgress' });
  expect(await new Client('Lost').join('ZZZZZ')).toEqual({ ok: false, error: 'roomNotFound' });
});

it('hands a disconnected seat to a bot and gives it back on return', async () => {
  const [a, b] = [new Client('Dana'), new Client('Omer')];
  const code = await a.create();
  await b.join(code);
  await a.send('room:start');
  a.socket.disconnect();
  await waitFor(() => b.room.seats[0].botControlled);
  expect(b.room.seats[1].isHost).toBe(true);

  const back = new Client('Dana', a.token);
  expect(await back.join(code)).toMatchObject({ ok: true });
  await waitFor(() => !!back.room);
  expect(back.room.yourSeat).toBe(0);
  expect(back.room.seats[0]).toMatchObject({ connected: true, botControlled: false });
});

it('keeps the host and the hand through a quick refresh', async () => {
  const a = new Client('Dana');
  const code = await a.create();
  await a.send('room:start');
  await waitFor(() => !!a.room.game?.legal);
  const { hand } = a.room.game!;
  a.socket.disconnect();
  const back = new Client('Dana', a.token);
  await back.join(code);
  await waitFor(() => !!back.room);
  expect(back.room.game!.hand).toEqual(hand);
  expect(back.room.seats[0].isHost).toBe(true);
});

it('enforces lobby limits and closes rooms everyone left', async () => {
  const people = ['A', 'B', 'C', 'D'].map((name) => new Client(name));
  const code = await people[0].create();
  for (const p of people.slice(1)) expect(await p.join(code)).toMatchObject({ ok: true });
  expect(await new Client('E').join(code)).toEqual({ ok: false, error: 'roomFull' });
  const settings = (playerCount: number, totalHands: number) =>
    people[0].send('room:settings', { playerCount, totalHands });
  expect(await settings(3, 3)).toEqual({ ok: false, error: 'tooManyPlayers' });
  expect(await settings(4, 5)).toEqual({ ok: false, error: 'invalid' });
  expect(await settings(4, 8)).toMatchObject({ ok: true });
  await people[0].send('room:start');
  await waitFor(() => !!people[0].room.game);
  expect(await savedRoom(code)).toBeTruthy();
  for (const p of people) expect(await p.send('room:leave')).toMatchObject({ ok: true });
  expect(await people[0].join(code)).toEqual({ ok: false, error: 'roomNotFound' });
  await vi.waitFor(async () => expect(await savedRoom(code)).toBeUndefined(), { timeout: 20_000, interval: 20 });
});

it('keeps rooms and games through a server restart', async () => {
  const [a, b] = [new Client('Dana'), new Client('Omer')];
  const code = await a.create();
  await b.join(code);
  await a.send('room:start');
  await waitFor(() => !!a.room.game);
  const { hand, scores } = a.room.game!;
  a.socket.disconnect();
  b.socket.disconnect();

  await app.close();
  const saved = await savedRoom(code);
  expect(saved).toMatchObject({ player_count: 4, host_id: a.token });
  expect(saved.game.hands).toContainEqual(hand);
  await startServer();

  const back = new Client('Dana', a.token);
  expect(await back.join(code)).toMatchObject({ ok: true });
  await waitFor(() => !!back.room);
  expect(back.room.yourSeat).toBe(0);
  expect(back.room.seats[0]).toMatchObject({ nickname: 'Dana', isHost: true });
  expect(back.room.seats[1]).toMatchObject({ nickname: 'Omer', connected: false });
  expect(back.room.game!.scores).toEqual(scores);
  // Bots carry on for whoever doesn't come back, so the game still finishes.
  back.autoplay();
  await waitFor(() => back.room.game?.phase === 'gameOver');
  // A stranger still can't take a seat in the restored game.
  expect(await new Client('Late').join(code)).toEqual({ ok: false, error: 'gameInProgress' });
});

it('refuses bad tokens, and game events outside a room', async () => {
  const stranger = new Client('Eve', 'not-a-token');
  const error = await new Promise<Error>((resolve) => stranger.socket.once('connect_error', resolve));
  expect(error.message).toBe('invalid');
  const a = new Client('Dana');
  expect(await a.send('game:next')).toEqual({ ok: false, error: 'notInRoom' });
});

describe('accounts', () => {
  const dana = { name: 'Dana', email: 'Dana@Example.com', password: 'correct horse' };

  async function register(client = new Client('Dana')) {
    const result = await client.send('auth:register', dana);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }

  it('creates an account, stays signed in with the session, and signs out', async () => {
    const guest = new Client('Guest');
    expect(await guest.send('auth:session')).toEqual({ ok: true, data: { user: null, googleClientId: 'test-client-id' } });

    const { session, user } = await register();
    expect(user).toEqual({ name: 'Dana', email: 'dana@example.com', points: 0, gamesPlayed: 0 });
    const [row] = await db.query('SELECT * FROM users');
    expect(row.password_hash).toMatch(/^scrypt:/);
    expect(row.password_hash).not.toContain(dana.password);
    expect(JSON.stringify(await db.query('SELECT * FROM sessions'))).not.toContain(session);

    const later = new Client('Dana', undefined, session);
    expect(await later.send('auth:session')).toMatchObject({ ok: true, data: { user: { name: 'Dana' } } });
    expect(await later.send('auth:logout')).toMatchObject({ ok: true });
    expect(await later.send('auth:session')).toMatchObject({ ok: true, data: { user: null } });
    const after = new Client('Dana', undefined, session);
    expect(await after.send('auth:session')).toMatchObject({ ok: true, data: { user: null } });
  });

  it('signs in with the right password only, and refuses a second account for an email', async () => {
    await register();
    const other = new Client('Other');
    expect(await other.send('auth:register', { ...dana, email: ' dana@EXAMPLE.com ' })).toEqual({ ok: false, error: 'emailTaken' });
    expect(await other.send('auth:login', { email: dana.email, password: 'wrong password' })).toEqual({ ok: false, error: 'badCredentials' });
    expect(await other.send('auth:login', { email: 'nobody@example.com', password: dana.password })).toEqual({ ok: false, error: 'badCredentials' });
    expect(await other.send('auth:register', { ...dana, email: 'not an email' })).toEqual({ ok: false, error: 'invalid' });
    expect(await other.send('auth:register', { ...dana, email: 'new@example.com', password: 'short' })).toEqual({ ok: false, error: 'invalid' });
    expect(await other.send('auth:login', { email: dana.email, password: dana.password })).toMatchObject({ ok: true, data: { user: { name: 'Dana' } } });
  });

  it('stops guessing passwords after 10 failures', async () => {
    await register();
    const guesser = new Client('Eve');
    for (let i = 0; i < 10; i++) {
      expect(await guesser.send('auth:login', { email: dana.email, password: `guess ${i}` })).toEqual({ ok: false, error: 'badCredentials' });
    }
    expect(await guesser.send('auth:login', { email: dana.email, password: dana.password })).toEqual({ ok: false, error: 'tooManyAttempts' });
  });

  it('signs in with Google, and links an account only through an email Google has verified', async () => {
    const google = (credential: string) => new Client('Gal').send('auth:google', { credential });
    expect(await google('forged')).toEqual({ ok: false, error: 'googleFailed' });

    const first = await google('google:111:gal@example.com:yes');
    expect(first).toMatchObject({ ok: true, data: { user: { name: 'Gal from Google', email: 'gal@example.com' } } });
    expect(await google('google:111:gal@example.com:yes')).toMatchObject({ ok: true });
    expect(await db.query('SELECT * FROM users')).toHaveLength(1);
    // A Google account has no password to sign in with.
    expect(await new Client('Gal').send('auth:login', { email: 'gal@example.com', password: 'anything' })).toEqual({ ok: false, error: 'badCredentials' });

    // Same verified email as a password account: the same account, now also signed in with Google.
    await register();
    const linked = await google('google:222:dana@example.com:yes');
    expect(linked).toMatchObject({ ok: true, data: { user: { name: 'Dana', email: 'dana@example.com' } } });
    expect(await db.query("SELECT * FROM users WHERE google_id = '222'")).toHaveLength(1);

    // An email Google hasn't verified proves nothing, so it gets a separate account without it.
    const unverified = await google('google:333:dana@example.com:no');
    expect(unverified).toMatchObject({ ok: true, data: { user: { name: 'Gal from Google', email: null } } });
    expect(await db.query('SELECT * FROM users')).toHaveLength(3);
  });

  it("plays under the account's name, and the seat follows the account to another tab", async () => {
    const first = new Client('ignored');
    const { session } = await register(first);
    const code = await first.create();
    expect(first.room.seats[0].nickname).toBe('Dana');
    await first.send('room:start');

    const secondTab = new Client('ignored', undefined, session);
    expect(await secondTab.join(code)).toMatchObject({ ok: true });
    await waitFor(() => !!secondTab.room);
    expect(secondTab.room.yourSeat).toBe(0);
    expect(secondTab.room.seats.filter((seat) => seat.kind === 'human')).toHaveLength(1);
    expect(secondTab.room.seats[0].isHost).toBe(true);

    // Signed out, the same tab is a stranger to the account's seat.
    await first.send('auth:logout');
    expect(await first.join(code)).toEqual({ ok: false, error: 'gameInProgress' });
  });
});

describe('points', () => {
  /** A client signed in to a new account of its own. */
  async function player(name: string) {
    const client = new Client(name);
    const result = await client.send('auth:register', { name, email: `${name}@example.com`, password: 'password1' });
    if (!result.ok) throw new Error(result.error);
    return client;
  }
  const totals = async (client: Client) => {
    const result = await client.send('auth:session');
    if (!result.ok || !result.data.user) throw new Error('not signed in');
    const { points, gamesPlayed } = result.data.user;
    return { points, gamesPlayed };
  };

  it('adds the final score of a finished game to each signed-in player, and nothing for guests', async () => {
    const [dana, omer] = [await player('Dana'), await player('Omer')];
    const guest = new Client('Guest');
    const code = await dana.create();
    await omer.join(code);
    await guest.join(code);
    await dana.send('room:start');
    for (const client of [dana, omer, guest]) client.autoplay();
    await waitFor(() => dana.room.game?.phase === 'gameOver');
    const scores = dana.room.game!.scores;

    await vi.waitFor(async () => expect(await totals(dana)).toEqual({ points: scores[0], gamesPlayed: 1 }));
    expect(await totals(omer)).toEqual({ points: scores[1], gamesPlayed: 1 });
    expect(await db.query('SELECT * FROM points')).toHaveLength(2);
  });

  it('takes 10 points from a player who leaves in the middle, who then gets nothing for the game', async () => {
    const [dana, omer] = [await player('Dana'), await player('Omer')];
    const code = await dana.create(3);
    await omer.join(code);
    await dana.send('room:start');
    await waitFor(() => !!omer.room.game);
    await omer.send('room:leave');
    await vi.waitFor(async () => expect(await totals(omer)).toEqual({ points: -10, gamesPlayed: 0 }));

    // Coming back and leaving again costs nothing more.
    await omer.join(code);
    await omer.send('room:leave');
    dana.autoplay();
    await waitFor(() => dana.room.game?.phase === 'gameOver');
    await vi.waitFor(async () => expect((await totals(dana)).gamesPlayed).toBe(1));
    expect(await totals(omer)).toEqual({ points: -10, gamesPlayed: 0 });
  });

  it("takes 10 points at the end from a player who disconnected and didn't come back", async () => {
    const [dana, omer] = [await player('Dana'), await player('Omer')];
    const code = await dana.create(3);
    await omer.join(code);
    await dana.send('room:start');
    await waitFor(() => !!omer.room.game);
    omer.socket.disconnect();
    await waitFor(() => dana.room.seats[1].botControlled);
    dana.autoplay();
    await waitFor(() => dana.room.game?.phase === 'gameOver');
    await vi.waitFor(async () => expect((await totals(dana)).gamesPlayed).toBe(1));
    const rows = await db.query(`SELECT points, reason FROM points JOIN users ON users.id = points.user_id WHERE users.name = 'Omer'`);
    expect(rows).toEqual([{ points: -10, reason: 'left' }]);
  });

  it('takes 10 points from everyone when an unfinished game closes because nobody came back', async () => {
    const dana = await player('Dana');
    const code = await dana.create();
    await dana.send('room:start');
    dana.socket.disconnect();
    await vi.waitFor(async () => expect(await savedRoom(code)).toBeUndefined(), { timeout: 20_000, interval: 20 });
    await vi.waitFor(async () => expect(await db.query('SELECT points, reason FROM points')).toEqual([{ points: -10, reason: 'left' }]));
  });
});
