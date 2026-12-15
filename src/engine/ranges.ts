import { type Card, sameCard } from './cards';
import { HandCategory, type HandValue, evaluateHand } from './evaluator';
import { chenScore } from './preflop';

const CORE_SIZE: Record<HandCategory, number> = {
  [HandCategory.HighCard]: 0,
  [HandCategory.Pair]: 2,
  [HandCategory.TwoPair]: 4,
  [HandCategory.ThreeOfAKind]: 3,
  [HandCategory.Straight]: 5,
  [HandCategory.Flush]: 5,
  [HandCategory.FullHouse]: 5,
  [HandCategory.FourOfAKind]: 4,
  [HandCategory.StraightFlush]: 5,
};

/** True when the hand's scoring cards (not just a kicker) include one of the player's own cards. */
export function usesHoleCards(made: HandValue, hole: readonly Card[]): boolean {
  return made.cards.slice(0, CORE_SIZE[made.category]).some((c) => hole.some((h) => sameCard(h, c)));
}

/**
 * Would a reasonable player keep betting with these cards? Used to narrow the
 * random hands the equity simulation deals to an opponent who has shown strength.
 */
export function isBettingHand(hole: readonly Card[], board: readonly Card[]): boolean {
  if (board.length < 3) return chenScore(hole) >= 6;
  const made = evaluateHand([...hole, ...board]);
  if (made.category >= HandCategory.Pair && usesHoleCards(made, hole)) return true;
  return board.length < 5 && hasStrongDraw(hole, board);
}

/** Four to a flush, or four to an open-ended straight, using at least one hole card. */
export function hasStrongDraw(hole: readonly Card[], board: readonly Card[]): boolean {
  const all = [...hole, ...board];
  for (const suit of ['s', 'h', 'd', 'c']) {
    const n = all.filter((c) => c.suit === suit).length;
    if (n === 4 && hole.some((c) => c.suit === suit)) return true;
  }
  const ranks = new Set<number>(all.map((c) => c.rank));
  // Open-ended: four in a row that can be completed at both ends (so not A-2-3-4 or J-Q-K-A).
  for (let low = 2; low <= 10; low++) {
    let run = true;
    for (let r = low; r < low + 4; r++) if (!ranks.has(r)) run = false;
    if (run && hole.some((c) => c.rank >= low && c.rank < low + 4)) return true;
  }
  return false;
}
