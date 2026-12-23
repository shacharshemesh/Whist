import { randomInt, randomUUID } from 'node:crypto';
import { chooseBotAction } from '@whist/shared/game/bot';
import { applyAction, createGame, handOptions, IllegalAction, startNextHand } from '@whist/shared/game/engine';
import type { Action, GameState, PlayerCount } from '@whist/shared/game/types';
import { viewFor } from '@whist/shared/game/view';
import type { RoomView } from '@whist/shared/protocol';
import { ClientError } from '../common/client-error';
import { LEAVE_PENALTY, type Award } from '../users/points.service';

export interface Timings {
  botMove: number;
  /** Extra time to look at a finished trick before a bot leads again. */
  trickPause: number;
  /** How long the hand summary stays before the next hand starts by itself. */
  handPause: number;
  /** How long a disconnected player has before a bot takes over. */
  grace: number;
  /** How long a disconnected player keeps a lobby seat. Long, because phones drop the connection while sharing the link. */
  lobbyGrace: number;
  emptyRoom: number;
}

export const DEFAULT_TIMINGS: Timings = {
  botMove: 900,
  trickPause: 1500,
  handPause: 20_000,
  grace: 20_000,
  lobbyGrace: 3 * 60_000,
  emptyRoom: 10 * 60_000,
};

/** Who is asking: their browser tab, and their account if signed in. */
export interface Player {
  playerId: string;
  userId: string | null;
}

interface Human {
  /** The secret token of the browser tab that took the sea~t. Never sent to other players. */
  playerId: string;
  /** The account that took the seat. Any tab signed in to it can play the seat. */
  userId: string | null;
  nickname: string;
  connections: Set<string>;
  botControlled: boolean;
  /** Left on purpose, so is not expected back. */
  left: boolean;
  /** Has already lost points for leaving this game. */
  penalized: boolean;
  graceTimer?: NodeJS.Timeout;
}

type Seat = Human | 'bot';

/** What the database keeps of a seat. Connections and timers only exist while the server runs. */
export type SeatRecord =
  | { kind: 'bot' }
  | {
      kind: 'human';
      playerId: string;
      userId?: string | null;
      nickname: string;
      botControlled: boolean;
      left: boolean;
      penalized?: boolean;
    };

/** What the database keeps of a room: enough to carry on after the server restarts. */
export interface RoomRecord {
  code: string;
  playerCount: PlayerCount;
  totalHands: number;
  hostId: string | null;
  seats: SeatRecord[];
  game: GameState | null;
  /** Names the current game for its players' points, so a game never counts twice. */
  gameId?: string | null;
}

export interface RoomDeps {
  timings: Timings;
  send: (connectionId: string, view: RoomView) => void;
  /** Called with the room's new state after every change. */
  save: (record: RoomRecord) => void;
  /** Adds to signed-in players' totals. */
  award: (gameId: string, awards: Award[]) => void;
}

const rng = () => randomInt(2 ** 32) / 2 ** 32;

export class Room {
  private seats: Seat[] = [];
  private hostId: string | null = null;
  private totalHands: number;
  private game: GameState | null = null;
  private gameId: string | null = null;
  private turnTimer?: NodeJS.Timeout;
  private emptyTimer?: NodeJS.Timeout;
  private ended = false;

  constructor(
    readonly code: string,
    private playerCount: PlayerCount,
    private deps: RoomDeps,
    private onClosed: () => void,
  ) {
    this.totalHands = playerCount;
  }

  /** A room saved before the server restarted. Nobody is connected yet; each player gets the usual time to come back. */
  static restore(record: RoomRecord, deps: RoomDeps, onClosed: () => void): Room {
    const room = new Room(record.code, record.playerCount, deps, onClosed);
    room.totalHands = record.totalHands;
    room.hostId = record.hostId;
    room.game = record.game;
    room.gameId = record.game ? (record.gameId ?? randomUUID()) : null;
    room.seats = record.seats.map((seat) =>
      seat.kind === 'bot'
        ? 'bot'
        : {
            playerId: seat.playerId,
            userId: seat.userId ?? null,
            nickname: seat.nickname,
            botControlled: seat.botControlled,
            left: seat.left,
            penalized: seat.penalized ?? false,
            connections: new Set<string>(),
          },
    );
    for (const human of room.humans()) if (!human.left && !human.botControlled) room.startGrace(human);
    room.changed();
    return room;
  }

  toRecord(): RoomRecord {
    return {
      code: this.code,
      playerCount: this.playerCount,
      totalHands: this.totalHands,
      hostId: this.hostId,
      seats: this.seats.map((seat) =>
        seat === 'bot'
          ? { kind: 'bot' }
          : {
              kind: 'human',
              playerId: seat.playerId,
              userId: seat.userId,
              nickname: seat.nickname,
              botControlled: seat.botControlled,
              left: seat.left,
              penalized: seat.penalized,
            },
      ),
      game: this.game,
      gameId: this.gameId,
    };
  }

  join(who: Player, nickname: string, connectionId: string) {
    let human = this.find(who);
    if (!human) {
      if (this.game) throw new ClientError('gameInProgress');
      if (this.seats.length >= this.playerCount) throw new ClientError('roomFull');
      human = { ...who, nickname, connections: new Set(), botControlled: false, left: false, penalized: false };
      this.seats.push(human);
    }
    clearTimeout(human.graceTimer);
    human.nickname = nickname;
    human.connections.add(connectionId);
    human.botControlled = false;
    human.left = false;
    this.changed();
  }

  disconnect(connectionId: string) {
    const human = this.humans().find((h) => h.connections.has(connectionId));
    if (!human?.connections.delete(connectionId) || human.connections.size) return;
    this.startGrace(human);
    this.changed();
  }

  leave(who: Player) {
    const human = this.require(who);
    human.connections.clear();
    human.left = true;
    if (this.inProgress()) this.penalize([human]);
    this.giveUpSeat(human);
  }

  updateSettings(who: Player, playerCount: PlayerCount, totalHands: number) {
    this.requireHost(who);
    if (this.game) throw new ClientError('gameInProgress');
    if (this.seats.length > playerCount) throw new ClientError('tooManyPlayers');
    if (!handOptions(playerCount).includes(totalHands)) throw new ClientError('invalid');
    this.playerCount = playerCount;
    this.totalHands = totalHands;
    this.changed();
  }

  start(who: Player) {
    this.requireHost(who);
    if (this.game) throw new ClientError('gameInProgress');
    while (this.seats.length < this.playerCount) this.seats.push('bot');
    this.game = createGame(this.playerCount, this.totalHands, rng);
    this.gameId = randomUUID();
    for (const human of this.humans()) human.penalized = false;
    // Anyone still missing from the lobby now gets the shorter in-game grace period.
    for (const human of this.humans()) if (!human.connections.size) this.startGrace(human);
    this.changed();
  }

  /** After a finished game: back to the lobby with whoever is still here. */
  backToLobby(who: Player) {
    this.requireHost(who);
    if (this.game?.phase !== 'gameOver') throw new ClientError('illegalAction');
    this.game = null;
    this.gameId = null;
    this.seats = this.humans().filter((human) => {
      if (!human.connections.size) clearTimeout(human.graceTimer);
      return human.connections.size > 0;
    });
    this.changed();
  }

  act(who: Player, action: Action) {
    const human = this.require(who);
    if (!this.game) throw new ClientError('illegalAction');
    let next: GameState;
    try {
      next = applyAction(this.game, this.seats.indexOf(human), action);
    } catch (error) {
      throw error instanceof IllegalAction ? new ClientError('illegalAction') : error;
    }
    this.setGame(next);
  }

  nextHand(who: Player) {
    this.requireHost(who);
    if (this.game?.phase !== 'handOver') throw new ClientError('illegalAction');
    this.setGame(startNextHand(this.game, rng));
  }

  /** The room has ended: stop its timers and remove it. */
  close() {
    // Closing before the end means everyone still in the game abandoned it.
    if (this.inProgress()) this.penalize(this.humans());
    this.suspend();
    this.ended = true;
    this.onClosed();
  }

  get closed() {
    return this.ended;
  }

  /** The server is stopping: stop the timers but keep the room, so it carries on after a restart. */
  suspend() {
    clearTimeout(this.turnTimer);
    clearTimeout(this.emptyTimer);
    for (const human of this.humans()) clearTimeout(human.graceTimer);
  }

  private setGame(game: GameState) {
    const finished = game.phase === 'gameOver' && this.game?.phase !== 'gameOver';
    this.game = game;
    if (finished) this.settle();
    this.changed();
  }

  private inProgress() {
    return !!this.game && this.game.phase !== 'gameOver';
  }

  /**
   * The game has just ended. Signed-in players who saw it through add their score to their total.
   * Those who left or never came back lose 10 instead, unless they already have.
   */
  private settle() {
    const awards: Award[] = [];
    const quitters: Human[] = [];
    this.seats.forEach((seat, i) => {
      if (seat === 'bot' || !seat.userId) return;
      if (seat.left || seat.botControlled) quitters.push(seat);
      else awards.push({ userId: seat.userId, points: this.game!.scores[i], reason: 'game' });
    });
    // One write, so the whole result is recorded together.
    this.deps.award(this.gameId!, [...awards, ...this.penalties(quitters)]);
  }

  /** Takes 10 points from each signed-in player here, once per game. */
  private penalize(humans: Human[]) {
    this.deps.award(this.gameId!, this.penalties(humans));
  }

  private penalties(humans: Human[]): Award[] {
    const awards: Award[] = [];
    for (const human of humans) {
      if (!human.userId || human.penalized) continue;
      human.penalized = true;
      awards.push({ userId: human.userId, points: LEAVE_PENALTY, reason: 'left' });
    }
    return awards;
  }

  private startGrace(human: Human) {
    const { grace, lobbyGrace } = this.deps.timings;
    clearTimeout(human.graceTimer);
    human.graceTimer = setTimeout(() => this.giveUpSeat(human), this.game ? grace : lobbyGrace);
  }

  private giveUpSeat(human: Human) {
    clearTimeout(human.graceTimer);
    if (this.game) human.botControlled = true;
    else this.seats = this.seats.filter((seat) => seat !== human);
    this.changed();
  }

  /** Every state change ends here: pick a host, reschedule timers, save and tell everyone. */
  private changed() {
    const humans = this.humans();
    const connected = humans.filter((human) => human.connections.size);

    clearTimeout(this.emptyTimer);
    clearTimeout(this.turnTimer);
    if (!connected.length) {
      // Nobody is watching, so the game waits. Close at once if nobody is expected back.
      if (humans.every((human) => human.left)) return this.close();
      this.deps.save(this.toRecord());
      this.emptyTimer = setTimeout(() => this.close(), this.deps.timings.emptyRoom);
      return;
    }

    // A host who only refreshed the page keeps the role during the grace period.
    const host = humans.find((human) => human.playerId === this.hostId);
    if (!host || host.botControlled) this.hostId = connected[0].playerId;
    this.deps.save(this.toRecord());

    this.scheduleTurn();
    for (const human of connected) {
      const view = this.viewFor(human);
      for (const id of human.connections) this.deps.send(id, view);
    }
  }

  private scheduleTurn() {
    const game = this.game;
    if (!game || game.phase === 'gameOver') return;
    const { botMove, trickPause, handPause } = this.deps.timings;
    if (game.phase === 'handOver') {
      this.turnTimer = setTimeout(() => this.setGame(startNextHand(game, rng)), handPause);
      return;
    }
    const seat = this.seats[game.turn];
    if (seat !== 'bot' && !seat.botControlled) return;
    const trickJustEnded = game.phase === 'trickPlay' && !game.trick.length && game.lastTrick;
    this.turnTimer = setTimeout(
      () => this.setGame(applyAction(game, game.turn, chooseBotAction(viewFor(game, game.turn)))),
      botMove + (trickJustEnded ? trickPause : 0),
    );
  }

  private viewFor(human: Human): RoomView {
    const yourSeat = this.seats.indexOf(human);
    return {
      code: this.code,
      status: this.game ? 'playing' : 'lobby',
      playerCount: this.playerCount,
      totalHands: this.totalHands,
      yourSeat,
      seats: this.seats.map((seat) =>
        seat === 'bot'
          ? { nickname: null, kind: 'bot', connected: true, botControlled: true, isHost: false }
          : {
              nickname: seat.nickname,
              kind: 'human',
              connected: seat.connections.size > 0,
              botControlled: seat.botControlled,
              isHost: seat.playerId === this.actingHostId(),
            },
      ),
      game: this.game && viewFor(this.game, yourSeat),
    };
  }

  /** Someone present can always start the game, but a host who returns to the lobby gets the role back. */
  private actingHostId() {
    const humans = this.humans();
    const host = humans.find((human) => human.playerId === this.hostId);
    if (this.game || host?.connections.size) return this.hostId;
    return humans.find((human) => human.connections.size)?.playerId ?? this.hostId;
  }

  private humans(): Human[] {
    return this.seats.filter((seat) => seat !== 'bot');
  }

  /** A seat taken with an account belongs to that account, in any tab. A guest's seat belongs to their tab. */
  private find({ playerId, userId }: Player) {
    return this.humans().find((human) => (human.userId !== null ? human.userId === userId : human.playerId === playerId));
  }

  private require(who: Player): Human {
    const human = this.find(who);
    if (!human) throw new ClientError('notInRoom');
    return human;
  }

  private requireHost(who: Player) {
    if (this.require(who).playerId !== this.actingHostId()) throw new ClientError('notHost');
  }
}
