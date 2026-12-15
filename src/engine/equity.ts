import { type Card, type Rng, cardId, createDeck } from './cards';
import { evaluateHand } from './evaluator';

export interface EquityEstimate {
  /** Share of simulations won outright. */
  win: number;
  /** Share of simulations that ended in a split. */
  tie: number;
  /** Expected share of the pot: wins plus split shares. */
  equity: number;
  iterations: number;
}

/**
 * Monte Carlo estimate of how often `hole` wins against `opponents` random hands,
 * given the community cards dealt so far. Opponents' cards are unknown, so they are
 * treated as random: a useful baseline, though real players fold their worst hands.
 */
export interface EquityOptions {
  /**
   * Narrows each opponent's random hand, e.g. to hands that would bet. Hands that fail
   * are redrawn a few times; after that the last draw is kept so the estimate never stalls.
   */
  opponentFilter?: (hole: Card[], board: readonly Card[]) => boolean;
}

export function estimateEquity(
  hole: readonly Card[],
  board: readonly Card[],
  opponents: number,
  iterations: number,
  rng: Rng,
  options: EquityOptions = {},
): EquityEstimate {
  if (opponents < 1) return { win: 1, tie: 0, equity: 1, iterations: 0 };
  const known = new Set([...hole, ...board].map(cardId));
  const stub = createDeck().filter((c) => !known.has(cardId(c)));
  const needBoard = 5 - board.length;
  const need = needBoard + opponents * 2;

  let wins = 0;
  let ties = 0;
  let share = 0;
  for (let it = 0; it < iterations; it++) {
    // Partial Fisher–Yates: only shuffle the cards we need.
    const swap = (k: number) => {
      const j = k + Math.floor(rng() * (stub.length - k));
      const t = stub[k];
      stub[k] = stub[j];
      stub[j] = t;
    };
    for (let k = 0; k < need; k++) swap(k);
    if (options.opponentFilter) {
      for (let o = 0; o < opponents; o++) {
        const off = needBoard + o * 2;
        for (let tries = 0; tries < 12 && !options.opponentFilter([stub[off], stub[off + 1]], board); tries++) {
          swap(off);
          swap(off + 1);
        }
      }
    }
    const fullBoard = [...board, ...stub.slice(0, needBoard)];
    const heroScore = evaluateHand([...hole, ...fullBoard]).score;
    let best = heroScore;
    let tiedWithHero = 1;
    let heroBeaten = false;
    for (let o = 0; o < opponents; o++) {
      const off = needBoard + o * 2;
      const score = evaluateHand([stub[off], stub[off + 1], ...fullBoard]).score;
      if (score > heroScore) {
        heroBeaten = true;
        break;
      }
      if (score === best) tiedWithHero++;
    }
    if (heroBeaten) continue;
    if (tiedWithHero === 1) {
      wins++;
      share += 1;
    } else {
      ties++;
      share += 1 / tiedWithHero;
    }
  }
  return { win: wins / iterations, tie: ties / iterations, equity: share / iterations, iterations };
}
