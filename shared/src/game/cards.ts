import type { Card, PlayedCard, PlayerCount, Rank, Suit } from './types';

/** Lowest to highest, as ranked in trump bidding. */
export const SUITS: readonly Suit[] = ['C', 'D', 'H', 'S'];
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
export const TRICKS = 13;

export type Rng = () => number;

export const suitOf = (card: Card) => card[0] as Suit;
export const rankOf = (card: Card) => Number(card.slice(1)) as Rank;

export const suitsFor = (players: PlayerCount) => (players === 3 ? SUITS.slice(1) : SUITS);

export function createDeck(players: PlayerCount): Card[] {
  return suitsFor(players).flatMap((suit) => RANKS.map((rank): Card => `${suit}${rank}`));
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Display order that alternates colours: spades, hearts, clubs, diamonds. */
const DISPLAY: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
export const sortHand = (cards: readonly Card[]) =>
  [...cards].sort((a, b) => DISPLAY[suitOf(a)] - DISPLAY[suitOf(b)] || rankOf(b) - rankOf(a));

export function beats(card: Card, current: Card, trump: Suit): boolean {
  if (suitOf(card) === suitOf(current)) return rankOf(card) > rankOf(current);
  return suitOf(card) === trump;
}

export function trickWinner(trick: readonly PlayedCard[], trump: Suit): PlayedCard {
  return trick.reduce((best, played) => (beats(played.card, best.card, trump) ? played : best));
}
