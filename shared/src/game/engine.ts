import { createDeck, shuffle, sortHand, suitOf, suitsFor, trickWinner, TRICKS, type Rng } from './cards';
import { scoreHand } from './scoring';
import type { Action, Card, GameState, Legal, PlayerCount, Suit, TrumpBid } from './types';

export class IllegalAction extends Error {}

export const minTrumpBid = (players: PlayerCount) => (players === 3 ? 6 : 5);

/** Hand counts that let every player bid first equally often. */
export const handOptions = (players: PlayerCount) => [players, players * 2, players * 3];

const sum = (values: readonly (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);

function deal(
  base: Pick<GameState, 'playerCount' | 'totalHands' | 'handNumber' | 'firstBidder' | 'scores' | 'history'>,
  rng: Rng,
): GameState {
  const n = base.playerCount;
  const deck = shuffle(createDeck(n), rng);
  return {
    ...base,
    phase: 'trumpBidding',
    turn: base.firstBidder,
    leadingBid: null,
    calls: Array(n).fill(null),
    consecutivePasses: 0,
    trump: null,
    contracts: Array(n).fill(null),
    tricksWon: Array(n).fill(0),
    trick: [],
    lastTrick: null,
    hands: Array.from({ length: n }, (_, i) => sortHand(deck.slice(i * TRICKS, (i + 1) * TRICKS))),
  };
}

export function createGame(playerCount: PlayerCount, totalHands: number, rng: Rng): GameState {
  return deal(
    {
      playerCount,
      totalHands,
      handNumber: 1,
      firstBidder: Math.floor(rng() * playerCount),
      scores: Array(playerCount).fill(0),
      history: [],
    },
    rng,
  );
}

export function startNextHand(state: GameState, rng: Rng): GameState {
  if (state.phase !== 'handOver') throw new IllegalAction('The hand is not over');
  const { playerCount, totalHands, scores, history } = state;
  return deal(
    {
      playerCount,
      totalHands,
      scores,
      history,
      handNumber: state.handNumber + 1,
      firstBidder: (state.firstBidder + 1) % playerCount,
    },
    rng,
  );
}

export function legalActions(state: GameState, seat: number): Legal | null {
  if (state.turn !== seat) return null;
  switch (state.phase) {
    case 'trumpBidding': {
      const available = suitsFor(state.playerCount);
      const lead = state.leadingBid;
      const minFor = (suit: Suit): number | null => {
        if (!available.includes(suit)) return null;
        if (!lead) return minTrumpBid(state.playerCount);
        const outranks = available.indexOf(suit) > available.indexOf(lead.suit);
        const min = outranks ? lead.count : lead.count + 1;
        return min <= TRICKS ? min : null;
      };
      return { kind: 'trump', minBySuit: { C: minFor('C'), D: minFor('D'), H: minFor('H'), S: minFor('S') } };
    }
    case 'contractBidding': {
      const isLast = state.contracts.filter((c) => c === null).length === 1;
      const hook = TRICKS - sum(state.contracts);
      const hookForbidden = isLast && hook >= 0 ? hook : null;
      const min = state.leadingBid?.seat === seat ? state.leadingBid.count : 0;
      const allowed: number[] = [];
      for (let n = min; n <= TRICKS; n++) if (n !== hookForbidden) allowed.push(n);
      return { kind: 'contract', allowed, hookForbidden };
    }
    case 'trickPlay':
      return { kind: 'play', cards: playableCards(state.hands[seat], state.trick[0]?.card) };
    default:
      return null;
  }
}

function playableCards(hand: Card[], lead: Card | undefined): Card[] {
  if (!lead) return hand;
  const following = hand.filter((card) => suitOf(card) === suitOf(lead));
  return following.length ? following : hand;
}

/** Returns the next state, or throws IllegalAction. Never mutates its input. */
export function applyAction(state: GameState, seat: number, action: Action): GameState {
  const legal = legalActions(state, seat);
  if (!legal) throw new IllegalAction('Not your turn');

  if (legal.kind === 'trump' && action.type === 'pass') return pass(state, seat);

  if (legal.kind === 'trump' && action.type === 'bidTrump') {
    const min = legal.minBySuit[action.suit];
    if (min === null || !Number.isInteger(action.count) || action.count < min || action.count > TRICKS) {
      throw new IllegalAction('Bid is not high enough');
    }
    const bid: TrumpBid = { seat, count: action.count, suit: action.suit };
    return {
      ...state,
      leadingBid: bid,
      calls: state.calls.with(seat, bid),
      consecutivePasses: 0,
      turn: next(state, seat),
    };
  }

  if (legal.kind === 'contract' && action.type === 'contract') {
    if (!legal.allowed.includes(action.count)) throw new IllegalAction('Contract is not allowed');
    const contracts = state.contracts.with(seat, action.count);
    const done = contracts.every((c) => c !== null);
    // Contracts start with the opener, so after the last one the turn is back at the opener, who leads.
    return { ...state, contracts, phase: done ? 'trickPlay' : 'contractBidding', turn: next(state, seat) };
  }

  if (legal.kind === 'play' && action.type === 'play') {
    if (!legal.cards.includes(action.card)) throw new IllegalAction('Card can not be played');
    return play(state, seat, action.card);
  }

  throw new IllegalAction('Wrong action for this phase');
}

const next = (state: GameState, seat: number) => (seat + 1) % state.playerCount;

function pass(state: GameState, seat: number): GameState {
  const consecutivePasses = state.consecutivePasses + 1;
  const passed: GameState = {
    ...state,
    calls: state.calls.with(seat, 'pass'),
    consecutivePasses,
    turn: next(state, seat),
  };
  const needed = state.leadingBid ? state.playerCount - 1 : state.playerCount;
  if (consecutivePasses < needed) return passed;
  return {
    ...passed,
    phase: 'contractBidding',
    trump: state.leadingBid?.suit ?? 'S',
    turn: state.leadingBid?.seat ?? state.firstBidder,
  };
}

function play(state: GameState, seat: number, card: Card): GameState {
  const hands = state.hands.with(
    seat,
    state.hands[seat].filter((c) => c !== card),
  );
  const trick = [...state.trick, { seat, card }];
  if (trick.length < state.playerCount) return { ...state, hands, trick, turn: next(state, seat) };

  const winner = trickWinner(trick, state.trump!).seat;
  const tricksWon = state.tricksWon.with(winner, state.tricksWon[winner] + 1);
  const resolved: GameState = {
    ...state,
    hands,
    trick: [],
    lastTrick: { cards: trick, winner },
    tricksWon,
    turn: winner,
  };
  if (hands.some((hand) => hand.length)) return resolved;

  const contracts = state.contracts as number[];
  const points = contracts.map((contract, i) => scoreHand(contract, tricksWon[i], sum(contracts)));
  return {
    ...resolved,
    phase: state.handNumber === state.totalHands ? 'gameOver' : 'handOver',
    scores: state.scores.map((score, i) => score + points[i]),
    history: [...state.history, { trump: state.trump!, contracts, tricks: tricksWon, points }],
  };
}
