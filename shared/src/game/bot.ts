import { beats, rankOf, suitOf, suitsFor, trickWinner } from './cards';
import type { Action, Card, GameView, PlayerCount, Suit } from './types';

/** Fitted against tricks actually won in simulated games; raw card counting underestimates. */
const CALIBRATION = { 3: { scale: 1.2, offset: 0.6 }, 4: { scale: 1.2, offset: 0.1 } };

/** Rough expected number of tricks for a hand with a given trump suit. */
export function estimateTricks(hand: readonly Card[], trump: Suit, players: PlayerCount): number {
  let total = 0;
  const trumps = hand.filter((c) => suitOf(c) === trump).length;
  for (const suit of suitsFor(players)) {
    const ranks = hand.filter((c) => suitOf(c) === suit).map(rankOf);
    const has = (rank: number) => ranks.some((r) => r === rank);
    const length = ranks.length;
    if (suit === trump) {
      if (has(14)) total += 1;
      if (has(13)) total += length >= 2 ? 0.9 : 0.5;
      if (has(12)) total += length >= 3 ? 0.75 : 0.3;
      const honours = ranks.filter((r) => r >= 12).length;
      // Small trumps win once the opponents run out.
      total += Math.max(0, length - Math.max(honours, 3)) * 0.8;
    } else {
      if (has(14)) total += length <= 5 ? 0.9 : 0.6;
      if (has(13)) total += length >= 2 && length <= 5 ? 0.6 : 0.3;
      if (has(12)) total += length >= 3 && length <= 5 ? 0.25 : 0.05;
      if (trumps >= 2 && trumps <= 5) total += length === 0 ? 1 : length === 1 ? 0.5 : 0;
    }
  }
  const { scale, offset } = CALIBRATION[players];
  return total * scale + offset;
}

const low = (cards: Card[]) => cards.reduce((a, b) => (rankOf(b) < rankOf(a) ? b : a));
const high = (cards: Card[]) => cards.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a));

/** Picks a legal action using only what the seat can see. */
export function chooseBotAction(view: GameView): Action {
  const { legal } = view;
  if (!legal) throw new Error('It is not this bot\'s turn');

  if (legal.kind === 'trump') {
    let best: { count: number; suit: Suit; margin: number } | null = null;
    for (const suit of suitsFor(view.playerCount)) {
      const count = legal.minBySuit[suit];
      if (count === null) continue;
      const margin = estimateTricks(view.hand, suit, view.playerCount) - count;
      if (margin >= -0.25 && (!best || margin > best.margin)) best = { count, suit, margin };
    }
    return best ? { type: 'bidTrump', count: best.count, suit: best.suit } : { type: 'pass' };
  }

  if (legal.kind === 'contract') {
    const estimate = estimateTricks(view.hand, view.trump!, view.playerCount);
    const count = legal.allowed.reduce((a, b) => (Math.abs(b - estimate) < Math.abs(a - estimate) ? b : a));
    return { type: 'contract', count };
  }

  return { type: 'play', card: chooseCard(view, legal.cards) };
}

function chooseCard(view: GameView, cards: Card[]): Card {
  const trump = view.trump!;
  const wantsTricks = view.tricksWon[view.seat] < view.contracts[view.seat]!;
  const side = cards.filter((c) => suitOf(c) !== trump);

  if (!view.trick.length) {
    if (!wantsTricks) return low(side.length ? side : cards);
    const strong = cards.filter((c) => rankOf(c) >= 13);
    return strong.length ? high(strong) : low(side.length ? side : cards);
  }

  const best = trickWinner(view.trick, trump).card;
  const winners = cards.filter((c) => beats(c, best, trump));
  const losers = cards.filter((c) => !beats(c, best, trump));
  const isLast = view.trick.length === view.playerCount - 1;

  if (wantsTricks) {
    if (winners.length) {
      const trumping = winners.every((c) => suitOf(c) === trump);
      return isLast || trumping ? low(winners) : high(winners);
    }
    const spare = losers.filter((c) => suitOf(c) !== trump);
    return low(spare.length ? spare : losers);
  }
  // Contract already met: get rid of the most dangerous card that still loses.
  if (losers.length) return high(losers);
  return isLast ? high(winners) : low(winners);
}
