import { expect, it } from 'vitest';
import { chooseBotAction } from '../src/game/bot';
import { applyAction, createGame, startNextHand } from '../src/game/engine';
import type { PlayerCount } from '../src/game/types';
import { viewFor } from '../src/game/view';

it.each([3, 4] as PlayerCount[])('%i bots finish 1,000 games legally', (players) => {
  let exact = 0;
  let results = 0;
  let points = 0;
  for (let i = 0; i < 1000; i++) {
    let state = createGame(players, players, Math.random);
    let steps = 0;
    while (state.phase !== 'gameOver') {
      if (++steps > 2000) throw new Error('Game is stuck');
      state =
        state.phase === 'handOver'
          ? startNextHand(state, Math.random)
          : applyAction(state, state.turn, chooseBotAction(viewFor(state, state.turn)));
    }
    expect(state.history).toHaveLength(players);
    for (const hand of state.history) {
      expect(hand.tricks.reduce((a, b) => a + b)).toBe(13);
      expect(hand.contracts.reduce((a, b) => a + b)).not.toBe(13);
      hand.contracts.forEach((c, s) => {
        results++;
        points += hand.points[s];
        if (c === hand.tricks[s]) exact++;
      });
    }
    expect(state.scores).toEqual(
      state.scores.map((_, s) => state.history.reduce((total, hand) => total + hand.points[s], 0)),
    );
  }
  console.log(`${players}p: exact ${((100 * exact) / results).toFixed(0)}%, ${(points / results).toFixed(1)} points/hand`);
});
