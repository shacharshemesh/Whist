import { legalActions } from './engine';
import type { GameState, GameView } from './types';

/** What one seat is allowed to know. Other players' cards must never leave the server. */
export function viewFor(state: GameState, seat: number): GameView {
  const { hands, ...publicState } = state;
  return {
    ...publicState,
    seat,
    hand: hands[seat],
    cardCounts: hands.map((hand) => hand.length),
    legal: legalActions(state, seat),
  };
}
