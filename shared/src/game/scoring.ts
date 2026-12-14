import { TRICKS } from './cards';

/** Points for one player in one hand (rules.md, section 6). */
export function scoreHand(contract: number, tricks: number, totalContracts: number): number {
  if (contract === 0) {
    if (tricks === 0) return totalContracts < TRICKS ? 50 : 25;
    return -50 + 10 * (tricks - 1);
  }
  if (contract === tricks) return 10 + contract ** 2;
  return -10 * Math.abs(contract - tricks);
}
