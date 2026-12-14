export type Suit = 'C' | 'D' | 'H' | 'S';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
/** Suit letter followed by rank, e.g. "S14" is the ace of spades. */
export type Card = `${Suit}${Rank}`;
export type PlayerCount = 3 | 4;

export type Phase = 'trumpBidding' | 'contractBidding' | 'trickPlay' | 'handOver' | 'gameOver';

export interface TrumpBid {
  seat: number;
  count: number;
  suit: Suit;
}

export interface PlayedCard {
  seat: number;
  card: Card;
}

export interface HandResult {
  trump: Suit;
  contracts: number[];
  tricks: number[];
  points: number[];
}

/** Everything about a game that all players may see. */
export interface PublicGame {
  playerCount: PlayerCount;
  totalHands: number;
  handNumber: number;
  firstBidder: number;
  phase: Phase;
  turn: number;
  leadingBid: TrumpBid | null;
  /** Each seat's latest call in this hand's trump bidding. */
  calls: (TrumpBid | 'pass' | null)[];
  consecutivePasses: number;
  trump: Suit | null;
  contracts: (number | null)[];
  tricksWon: number[];
  trick: PlayedCard[];
  lastTrick: { cards: PlayedCard[]; winner: number } | null;
  scores: number[];
  history: HandResult[];
}

export interface GameState extends PublicGame {
  hands: Card[][];
}

export type Action =
  | { type: 'pass' }
  | { type: 'bidTrump'; count: number; suit: Suit }
  | { type: 'contract'; count: number }
  | { type: 'play'; card: Card };

export type Legal =
  /** Lowest allowed count per suit; null when the suit can't be bid. */
  | { kind: 'trump'; minBySuit: Record<Suit, number | null> }
  | { kind: 'contract'; allowed: number[]; hookForbidden: number | null }
  | { kind: 'play'; cards: Card[] };

export interface GameView extends PublicGame {
  seat: number;
  hand: Card[];
  cardCounts: number[];
  legal: Legal | null;
}
