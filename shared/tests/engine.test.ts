import { describe, expect, it } from 'vitest';
import { createDeck, trickWinner } from '../src/game/cards';
import { applyAction, createGame, legalActions, startNextHand } from '../src/game/engine';
import { scoreHand } from '../src/game/scoring';
import type { Action, Card, GameState, PlayerCount } from '../src/game/types';
import { viewFor } from '../src/game/view';

/** rng of 0 makes seat 0 the first bidder. */
const game = (players: PlayerCount = 4, hands: number = players) => createGame(players, hands, () => 0);
const pass: Action = { type: 'pass' };
const bid = (count: number, suit: 'C' | 'D' | 'H' | 'S'): Action => ({ type: 'bidTrump', count, suit });
const contract = (count: number): Action => ({ type: 'contract', count });
/** Applies actions in turn order. */
const run = (state: GameState, ...actions: Action[]) =>
  actions.reduce((s, action) => applyAction(s, s.turn, action), state);

describe('deal', () => {
  it('gives 13 unique cards to each player', () => {
    for (const players of [3, 4] as const) {
      const hands = createGame(players, players, Math.random).hands;
      expect(hands.map((h) => h.length)).toEqual(Array(players).fill(13));
      expect(new Set(hands.flat()).size).toBe(players * 13);
    }
  });
  it('removes clubs with 3 players', () => {
    expect(createDeck(3)).toHaveLength(39);
    expect(createDeck(3).some((c) => c.startsWith('C'))).toBe(false);
  });
});

describe('trump bidding', () => {
  it('enforces the minimum bid per mode', () => {
    expect(() => run(game(), bid(4, 'S'))).toThrow();
    expect(run(game(), bid(5, 'C')).leadingBid?.count).toBe(5);
    expect(() => run(game(3), bid(5, 'S'))).toThrow();
    expect(() => run(game(3), bid(6, 'C'))).toThrow();
    expect(run(game(3), bid(6, 'D')).leadingBid?.count).toBe(6);
  });
  it('requires a higher count, or the same count in a higher suit', () => {
    expect(run(game(), bid(6, 'S'), bid(7, 'C')).leadingBid).toMatchObject({ count: 7, suit: 'C' });
    expect(run(game(), bid(5, 'D'), bid(5, 'H')).leadingBid).toMatchObject({ count: 5, suit: 'H' });
    expect(() => run(game(), bid(5, 'H'), bid(5, 'D'))).toThrow();
    expect(() => run(game(), bid(5, 'H'), bid(5, 'H'))).toThrow();
    expect(() => run(game(), bid(14, 'H'))).toThrow();
  });
  it('lets a player bid again after passing', () => {
    const state = run(game(), pass, bid(5, 'C'), pass, pass, bid(6, 'H'), pass, pass, pass);
    expect(state).toMatchObject({ phase: 'contractBidding', trump: 'H', turn: 0 });
  });
  it('sets spades and returns to the first bidder when everyone passes', () => {
    const state = run(game(), pass, pass, pass, pass);
    expect(state).toMatchObject({ phase: 'contractBidding', trump: 'S', turn: 0 });
    expect(legalActions(state, 0)).toMatchObject({ kind: 'contract', hookForbidden: null });
    expect(run(state, contract(0)).contracts[0]).toBe(0);
  });
  it('rejects out of turn actions', () => {
    expect(() => applyAction(game(), 1, pass)).toThrow();
  });
});

describe('contract bidding', () => {
  const won = () => run(game(), pass, bid(7, 'D'), pass, pass, pass);
  it('holds the trump winner to their bid', () => {
    expect(won().turn).toBe(1);
    expect(() => run(won(), contract(6))).toThrow();
    expect(run(won(), contract(8)).contracts[1]).toBe(8);
  });
  it('forbids a total of 13 for the last player only', () => {
    const state = run(won(), contract(7), contract(2), contract(1));
    expect(legalActions(state, 0)).toMatchObject({ hookForbidden: 3 });
    expect(() => run(state, contract(3))).toThrow();
    const over = run(state, contract(4));
    expect(over).toMatchObject({ phase: 'trickPlay', turn: 1 });
  });
  it('has no forbidden number once the total is past 13', () => {
    const state = run(won(), contract(10), contract(4), contract(0));
    expect(legalActions(state, 0)).toMatchObject({ hookForbidden: null });
  });
});

describe('trick play', () => {
  const playing = (hands: Card[][]): GameState => ({
    ...run(game(), pass, pass, pass, pass, contract(1), contract(1), contract(1), contract(1)),
    hands,
  });
  it('requires following suit, and allows anything without it', () => {
    const state = playing([['H5', 'D2'], ['H9', 'S2'], ['D3', 'S3'], ['H2', 'C2']]);
    const led = run(state, { type: 'play', card: 'H5' });
    expect(legalActions(led, 1)).toEqual({ kind: 'play', cards: ['H9'] });
    expect(() => run(led, { type: 'play', card: 'S2' })).toThrow();
    const second = run(led, { type: 'play', card: 'H9' });
    expect(legalActions(second, 2)).toEqual({ kind: 'play', cards: ['D3', 'S3'] });
    const done = run(second, { type: 'play', card: 'S3' }, { type: 'play', card: 'H2' });
    expect(done).toMatchObject({ turn: 2, tricksWon: [0, 0, 1, 0], trick: [] });
  });
  it('is won by the highest trump, otherwise the highest lead suit card', () => {
    const trick = (...cards: Card[]) => cards.map((card, seat) => ({ seat, card }));
    expect(trickWinner(trick('H5', 'H14', 'D14', 'H10'), 'S').seat).toBe(1);
    expect(trickWinner(trick('H14', 'S2', 'S9', 'H13'), 'S').seat).toBe(2);
  });
});

describe('scoring', () => {
  it.each([
    [3, 3, 12, 19],
    [1, 1, 14, 11],
    [0, 0, 12, 50],
    [0, 0, 14, 25],
    [3, 5, 12, -20],
    [5, 3, 12, -20],
    [0, 1, 12, -50],
    [0, 2, 12, -40],
    [0, 3, 14, -30],
    [0, 6, 14, 0],
    [0, 7, 14, 10],
  ])('bid %i, won %i, total %i gives %i', (contractBid, tricks, total, points) => {
    expect(scoreHand(contractBid, tricks, total)).toBe(points);
  });
});

it('moves the first bidder clockwise each hand', () => {
  const next = startNextHand({ ...game(), firstBidder: 3, phase: 'handOver' }, Math.random);
  expect(next).toMatchObject({ handNumber: 2, firstBidder: 0, turn: 0, phase: 'trumpBidding' });
});

it('never shows other hands in a view', () => {
  const state = game();
  const json = JSON.stringify(viewFor(state, 0));
  for (const card of state.hands.slice(1).flat()) expect(json).not.toContain(`"${card}"`);
});
