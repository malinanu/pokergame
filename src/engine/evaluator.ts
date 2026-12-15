import { type Card, rankName } from './cards';

export enum HandCategory {
  HighCard = 0,
  Pair = 1,
  TwoPair = 2,
  ThreeOfAKind = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  FourOfAKind = 7,
  StraightFlush = 8,
}

export const CATEGORY_NAMES: Record<HandCategory, string> = {
  [HandCategory.HighCard]: 'High card',
  [HandCategory.Pair]: 'One pair',
  [HandCategory.TwoPair]: 'Two pair',
  [HandCategory.ThreeOfAKind]: 'Three of a kind',
  [HandCategory.Straight]: 'Straight',
  [HandCategory.Flush]: 'Flush',
  [HandCategory.FullHouse]: 'Full house',
  [HandCategory.FourOfAKind]: 'Four of a kind',
  [HandCategory.StraightFlush]: 'Straight flush',
};

export interface HandValue {
  category: HandCategory;
  /** Ranks that decide ties within the category, most important first. */
  tiebreak: number[];
  /** The five cards that make the hand, in tiebreak order. */
  cards: Card[];
  /** Single comparable number: higher is better. */
  score: number;
}

function makeScore(category: HandCategory, tiebreak: number[]): number {
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (tiebreak[i] ?? 0);
  return score;
}

function value(category: HandCategory, tiebreak: number[], cards: Card[]): HandValue {
  return { category, tiebreak, cards, score: makeScore(category, tiebreak) };
}

/** Highest straight in a set of distinct ranks (descending). Returns the top rank, or 0. Handles the A-2-3-4-5 "wheel". */
function findStraightTop(ranksDesc: number[]): number {
  const set = new Set(ranksDesc);
  if (set.has(14)) set.add(1);
  for (let top = 14; top >= 5; top--) {
    let ok = true;
    for (let r = top; r > top - 5; r--) {
      if (!set.has(r)) {
        ok = false;
        break;
      }
    }
    if (ok) return top;
  }
  return 0;
}

function straightCards(cards: Card[], top: number): Card[] {
  const out: Card[] = [];
  for (let r = top; r > top - 5; r--) {
    const want = r === 1 ? 14 : r;
    out.push(cards.find((c) => c.rank === want)!);
  }
  return out;
}

/**
 * Evaluates the best five-card poker hand from 5 to 7 cards.
 */
export function evaluateHand(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateHand needs 5-7 cards, got ${cards.length}`);
  }
  const sorted = cards.slice().sort((a, b) => b.rank - a.rank);

  // Flush and straight flush.
  const bySuit = new Map<string, Card[]>();
  for (const c of sorted) {
    const list = bySuit.get(c.suit) ?? [];
    list.push(c);
    bySuit.set(c.suit, list);
  }
  let flushCards: Card[] | null = null;
  for (const list of bySuit.values()) if (list.length >= 5) flushCards = list;

  if (flushCards) {
    const top = findStraightTop(flushCards.map((c) => c.rank));
    if (top) {
      const sf = straightCards(flushCards, top);
      return value(HandCategory.StraightFlush, [top], sf);
    }
  }

  // Group by rank: sort groups by size, then rank.
  const byRank = new Map<number, Card[]>();
  for (const c of sorted) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  const groups = [...byRank.entries()]
    .map(([rank, list]) => ({ rank, list }))
    .sort((a, b) => b.list.length - a.list.length || b.rank - a.rank);

  const kickers = (exclude: number[], n: number): Card[] =>
    sorted.filter((c) => !exclude.includes(c.rank)).slice(0, n);

  if (groups[0].list.length === 4) {
    const quad = groups[0];
    const k = kickers([quad.rank], 1);
    return value(HandCategory.FourOfAKind, [quad.rank, k[0].rank], [...quad.list, ...k]);
  }

  if (groups[0].list.length === 3) {
    const trips = groups[0];
    const pairPart = groups.slice(1).find((g) => g.list.length >= 2);
    if (pairPart) {
      return value(
        HandCategory.FullHouse,
        [trips.rank, pairPart.rank],
        [...trips.list, ...pairPart.list.slice(0, 2)],
      );
    }
  }

  if (flushCards) {
    const five = flushCards.slice(0, 5);
    return value(HandCategory.Flush, five.map((c) => c.rank), five);
  }

  const straightTop = findStraightTop([...byRank.keys()]);
  if (straightTop) {
    return value(HandCategory.Straight, [straightTop], straightCards(sorted, straightTop));
  }

  if (groups[0].list.length === 3) {
    const trips = groups[0];
    const k = kickers([trips.rank], 2);
    return value(HandCategory.ThreeOfAKind, [trips.rank, ...k.map((c) => c.rank)], [...trips.list, ...k]);
  }

  if (groups[0].list.length === 2 && groups[1]?.list.length === 2) {
    const [hi, lo] = [groups[0], groups[1]];
    const k = kickers([hi.rank, lo.rank], 1);
    return value(HandCategory.TwoPair, [hi.rank, lo.rank, k[0].rank], [...hi.list, ...lo.list, ...k]);
  }

  if (groups[0].list.length === 2) {
    const pair = groups[0];
    const k = kickers([pair.rank], 3);
    return value(HandCategory.Pair, [pair.rank, ...k.map((c) => c.rank)], [...pair.list, ...k]);
  }

  const five = sorted.slice(0, 5);
  return value(HandCategory.HighCard, five.map((c) => c.rank), five);
}

/** Positive if a beats b, negative if b beats a, 0 for a tie. */
export function compareHands(a: HandValue, b: HandValue): number {
  return a.score - b.score;
}

/** Plain-English name of a hand, e.g. "Full house, Kings full of Sevens". */
export function describeHand(hand: HandValue): string {
  const t = hand.tiebreak;
  switch (hand.category) {
    case HandCategory.StraightFlush:
      return t[0] === 14 ? 'Royal flush' : `Straight flush, ${rankName(t[0])}-high`;
    case HandCategory.FourOfAKind:
      return `Four of a kind, ${rankName(t[0], true)}`;
    case HandCategory.FullHouse:
      return `Full house, ${rankName(t[0], true)} full of ${rankName(t[1], true)}`;
    case HandCategory.Flush:
      return `Flush, ${rankName(t[0])}-high`;
    case HandCategory.Straight:
      return `Straight, ${rankName(t[0])}-high`;
    case HandCategory.ThreeOfAKind:
      return `Three of a kind, ${rankName(t[0], true)}`;
    case HandCategory.TwoPair:
      return `Two pair, ${rankName(t[0], true)} and ${rankName(t[1], true)}`;
    case HandCategory.Pair:
      return `Pair of ${rankName(t[0], true)}`;
    case HandCategory.HighCard:
      return `${rankName(t[0])}-high`;
  }
}

/** What each tiebreak position means for a category, used to explain close showdowns. */
function tiebreakLabel(category: HandCategory, index: number): string {
  switch (category) {
    case HandCategory.HighCard:
      return index === 0 ? 'highest card' : 'next highest card (kicker)';
    case HandCategory.Pair:
      return index === 0 ? 'pair' : 'kicker';
    case HandCategory.TwoPair:
      return index === 0 ? 'top pair' : index === 1 ? 'second pair' : 'kicker';
    case HandCategory.ThreeOfAKind:
      return index === 0 ? 'three of a kind' : 'kicker';
    case HandCategory.Straight:
    case HandCategory.StraightFlush:
      return 'top card of the straight';
    case HandCategory.Flush:
      return index === 0 ? 'highest flush card' : 'next flush card';
    case HandCategory.FullHouse:
      return index === 0 ? 'three-of-a-kind part' : 'pair part';
    case HandCategory.FourOfAKind:
      return index === 0 ? 'four of a kind' : 'kicker';
  }
}

/**
 * Explains in one sentence why `winner` beats (or ties) `loser`.
 * Names are used as written, e.g. "Nora" and "you".
 */
export function explainComparison(winnerName: string, winner: HandValue, loserName: string, loser: HandValue): string {
  if (winner.category !== loser.category) {
    return `${winnerName} (${describeHand(winner)}) beats ${loserName} (${describeHand(loser)}) because ${CATEGORY_NAMES[winner.category].toLowerCase()} ranks above ${CATEGORY_NAMES[loser.category].toLowerCase()}.`;
  }
  for (let i = 0; i < winner.tiebreak.length; i++) {
    const w = winner.tiebreak[i];
    const l = loser.tiebreak[i];
    if (w !== l) {
      const label = tiebreakLabel(winner.category, i);
      const isYou = (n: string) => n.toLowerCase() === 'you';
      const winnerPoss = isYou(winnerName) ? `${winnerName === 'You' ? 'Your' : 'your'}` : `${winnerName}'s`;
      const loserPoss = isYou(loserName) ? 'yours' : `${loserName}'s`;
      return `Both have ${CATEGORY_NAMES[winner.category].toLowerCase()}, but ${winnerPoss} ${label} (${rankName(w)}) is higher than ${loserPoss} (${rankName(l)}).`;
    }
  }
  return `${winnerName} and ${loserName} have exactly the same five-card hand (${describeHand(winner)}), so they split the pot.`;
}

export interface RankingInfo {
  category: HandCategory;
  name: string;
  description: string;
  example: string;
}

/** Reference table, strongest first. */
export const HAND_RANKINGS: RankingInfo[] = [
  { category: HandCategory.StraightFlush, name: 'Straight flush', description: 'Five cards in a row, all the same suit. Ace-high is a royal flush, the best hand in the game.', example: 'Ah Kh Qh Jh Th' },
  { category: HandCategory.FourOfAKind, name: 'Four of a kind', description: 'Four cards of the same rank.', example: '9s 9h 9d 9c Kd' },
  { category: HandCategory.FullHouse, name: 'Full house', description: 'Three of one rank plus a pair of another. Compare the three first, then the pair.', example: 'Qs Qh Qd 4c 4s' },
  { category: HandCategory.Flush, name: 'Flush', description: 'Any five cards of the same suit. The highest card decides ties, then the next.', example: 'Ad Jd 8d 6d 2d' },
  { category: HandCategory.Straight, name: 'Straight', description: 'Five cards in a row of mixed suits. Ace can be high (10-J-Q-K-A) or low (A-2-3-4-5).', example: '9c 8d 7s 6h 5c' },
  { category: HandCategory.ThreeOfAKind, name: 'Three of a kind', description: 'Three cards of the same rank.', example: '7s 7h 7d Kc 2s' },
  { category: HandCategory.TwoPair, name: 'Two pair', description: 'Two different pairs. The higher pair decides first, then the lower pair, then the kicker.', example: 'Js Jd 5c 5h Ad' },
  { category: HandCategory.Pair, name: 'One pair', description: 'Two cards of the same rank. If pairs tie, the highest other card (the kicker) decides.', example: 'Th Tc Ks 8d 3c' },
  { category: HandCategory.HighCard, name: 'High card', description: 'None of the above. The highest card plays, then the next, and so on.', example: 'As Qd 9h 6c 3s' },
];
