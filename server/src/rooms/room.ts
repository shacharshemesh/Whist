import { randomInt } from 'node:crypto';
import { chooseBotAction } from '@whist/shared/game/bot';
import { applyAction, createGame, handOptions, IllegalAction, startNextHand } from '@whist/shared/game/engine';
import type { Action, GameState, PlayerCount } from '@whist/shared/game/types';
import { viewFor } from '@whist/shared/game/view';
import type { ErrorCode, RoomView } from '@whist/shared/protocol';

export class RoomError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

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

interface Human {
  /** The browser tab's secret token. Never sent to other players. */
  playerId: string;
  nickname: string;
  connections: Set<string>;
  botControlled: boolean;
  /** Left on purpose, so is not expected back. */
  left: boolean;
  graceTimer?: NodeJS.Timeout;
}

type Seat = Human | 'bot';

/** What the database keeps of a seat. Connections and timers only exist while the server runs. */
export type SeatRecord =
  | { kind: 'bot' }
  | { kind: 'human'; playerId: string; nickname: string; botControlled: boolean; left: boolean };

/** What the database keeps of a room: enough to carry on after the server restarts. */
export interface RoomRecord {
  code: string;
  playerCount: PlayerCount;
  totalHands: number;
  hostId: string | null;
  seats: SeatRecord[];
  game: GameState | null;
}

export interface RoomDeps {
  timings: Timings;
  send: (connectionId: string, view: RoomView) => void;
  /** Called with the room's new state after every change. */
  save: (record: RoomRecord) => void;
}

const rng = () => randomInt(2 ** 32) / 2 ** 32;

export class Room {
  private seats: Seat[] = [];
  private hostId: string | null = null;
  private totalHands: number;
  private game: GameState | null = null;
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
    room.seats = record.seats.map((seat) =>
      seat.kind === 'bot'
        ? 'bot'
        : {
            playerId: seat.playerId,
            nickname: seat.nickname,
            botControlled: seat.botControlled,
            left: seat.left,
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
              nickname: seat.nickname,
              botControlled: seat.botControlled,
              left: seat.left,
            },
      ),
      game: this.game,
    };
  }

  join(playerId: string, nickname: string, connectionId: string) {
    let human = this.find(playerId);
    if (!human) {
      if (this.game) throw new RoomError('gameInProgress');
      if (this.seats.length >= this.playerCount) throw new RoomError('roomFull');
      human = { playerId, nickname, connections: new Set(), botControlled: false, left: false };
      this.seats.push(human);
    }
    clearTimeout(human.graceTimer);
    human.nickname = nickname;
    human.connections.add(connectionId);
    human.botControlled = false;
    human.left = false;
    this.changed();
  }

  disconnect(playerId: string, connectionId: string) {
    const human = this.find(playerId);
    if (!human?.connections.delete(connectionId) || human.connections.size) return;
    this.startGrace(human);
    this.changed();
  }

  leave(playerId: string) {
    const human = this.require(playerId);
    human.connections.clear();
    human.left = true;
    this.giveUpSeat(human);
  }

  updateSettings(playerId: string, playerCount: PlayerCount, totalHands: number) {
    this.requireHost(playerId);
    if (this.game) throw new RoomError('gameInProgress');
    if (this.seats.length > playerCount) throw new RoomError('tooManyPlayers');
    if (!handOptions(playerCount).includes(totalHands)) throw new RoomError('invalid');
    this.playerCount = playerCount;
    this.totalHands = totalHands;
    this.changed();
  }

  start(playerId: string) {
    this.requireHost(playerId);
    if (this.game) throw new RoomError('gameInProgress');
    while (this.seats.length < this.playerCount) this.seats.push('bot');
    this.game = createGame(this.playerCount, this.totalHands, rng);
    // Anyone still missing from the lobby now gets the shorter in-game grace period.
    for (const human of this.humans()) if (!human.connections.size) this.startGrace(human);
    this.changed();
  }

  /** After a finished game: back to the lobby with whoever is still here. */
  backToLobby(playerId: string) {
    this.requireHost(playerId);
    if (this.game?.phase !== 'gameOver') throw new RoomError('illegalAction');
    this.game = null;
    this.seats = this.humans().filter((human) => {
      if (!human.connections.size) clearTimeout(human.graceTimer);
      return human.connections.size > 0;
    });
    this.changed();
  }

  act(playerId: string, action: Action) {
    const human = this.require(playerId);
    if (!this.game) throw new RoomError('illegalAction');
    let next: GameState;
    try {
      next = applyAction(this.game, this.seats.indexOf(human), action);
    } catch (error) {
      throw error instanceof IllegalAction ? new RoomError('illegalAction') : error;
    }
    this.setGame(next);
  }

  nextHand(playerId: string) {
    this.requireHost(playerId);
    if (this.game?.phase !== 'handOver') throw new RoomError('illegalAction');
    this.setGame(startNextHand(this.game, rng));
  }

  /** The room has ended: stop its timers and remove it. */
  close() {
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
    this.game = game;
    this.changed();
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

  private find(playerId: string) {
    return this.humans().find((human) => human.playerId === playerId);
  }

  private require(playerId: string): Human {
    const human = this.find(playerId);
    if (!human) throw new RoomError('notInRoom');
    return human;
  }

  private requireHost(playerId: string) {
    this.require(playerId);
    if (playerId !== this.actingHostId()) throw new RoomError('notHost');
  }
}
