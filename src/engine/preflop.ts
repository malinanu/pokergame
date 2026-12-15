import { type Card, rankName } from './cards';

/**
 * Chen formula: a quick, well-known way to score two starting cards.
 * Scores run from -1 (7-2 offsuit) to 20 (pocket Aces).
 */
export function chenScore(hole: readonly Card[]): number {
  if (hole.length !== 2) throw new Error('chenScore needs exactly two cards');
  const [a, b] = hole[0].rank >= hole[1].rank ? [hole[0], hole[1]] : [hole[1], hole[0]];
  const base = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  let score = base(a.rank);
  if (a.rank === b.rank) {
    score = Math.max(5, score * 2);
    return Math.ceil(score);
  }
  if (a.suit === b.suit) score += 2;
  const gap = a.rank - b.rank - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && a.rank < 12) score += 1;
  return Math.ceil(score);
}

export type StartingTier = 'Premium' | 'Strong' | 'Playable' | 'Marginal' | 'Weak';

export function startingTier(hole: readonly Card[]): StartingTier {
  const s = chenScore(hole);
  if (s >= 12) return 'Premium';
  if (s >= 10) return 'Strong';
  if (s >= 7) return 'Playable';
  if (s >= 5) return 'Marginal';
  return 'Weak';
}

export const TIER_NOTES: Record<StartingTier, string> = {
  Premium: 'one of the best starting hands. Raise with it from any seat.',
  Strong: 'a strong start. Raising is usually right, and it can call a raise.',
  Playable: 'worth playing, especially from a late seat or when it is cheap.',
  Marginal: 'a speculative hand. Play it only cheaply and from a late seat.',
  Weak: 'a weak start. Folding is usually right unless you can see the flop for free.',
};

/** E.g. "Pocket Sevens", "Ace-King suited", "Ten-Four offsuit". */
export function describeStartingHand(hole: readonly Card[]): string {
  const [a, b] = hole[0].rank >= hole[1].rank ? [hole[0], hole[1]] : [hole[1], hole[0]];
  if (a.rank === b.rank) return `Pocket ${rankName(a.rank, true)}`;
  return `${rankName(a.rank)}-${rankName(b.rank)} ${a.suit === b.suit ? 'suited' : 'offsuit'}`;
}
