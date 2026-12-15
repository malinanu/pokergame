export type Suit = 's' | 'h' | 'd' | 'c';
/** 2..14, where 11 = Jack, 12 = Queen, 13 = King, 14 = Ace. */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: Rank;
  suit: Suit;
}

export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'];
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const RANK_CHARS: Record<Rank, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
  10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

const RANK_NAMES: Record<Rank, [string, string]> = {
  2: ['Two', 'Twos'], 3: ['Three', 'Threes'], 4: ['Four', 'Fours'], 5: ['Five', 'Fives'],
  6: ['Six', 'Sixes'], 7: ['Seven', 'Sevens'], 8: ['Eight', 'Eights'], 9: ['Nine', 'Nines'],
  10: ['Ten', 'Tens'], 11: ['Jack', 'Jacks'], 12: ['Queen', 'Queens'], 13: ['King', 'Kings'],
  14: ['Ace', 'Aces'],
};

export const SUIT_SYMBOLS: Record<Suit, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const SUIT_NAMES: Record<Suit, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

export function rankChar(rank: Rank): string {
  return RANK_CHARS[rank];
}

export function rankName(rank: number, plural = false): string {
  const names = RANK_NAMES[rank as Rank];
  if (!names) throw new Error(`Invalid rank ${rank}`);
  return plural ? names[1] : names[0];
}

/** Short label used on cards, e.g. "10" rather than "T" for readability. */
export function rankLabel(rank: Rank): string {
  return rank === 10 ? '10' : RANK_CHARS[rank];
}

export function cardToString(card: Card): string {
  return `${RANK_CHARS[card.rank]}${card.suit}`;
}

export function cardName(card: Card): string {
  return `${rankName(card.rank)} of ${SUIT_NAMES[card.suit]}`;
}

export function cardId(card: Card): number {
  return (card.rank - 2) * 4 + SUITS.indexOf(card.suit);
}

export function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

/** Parses "Ah", "Td", "10c". */
export function parseCard(text: string): Card {
  const t = text.trim();
  const suit = t.slice(-1).toLowerCase() as Suit;
  const r = t.slice(0, -1).toUpperCase();
  if (!SUITS.includes(suit)) throw new Error(`Invalid suit in "${text}"`);
  const rank = r === '10' ? 10 : (Number(Object.entries(RANK_CHARS).find(([, c]) => c === r)?.[0]) as Rank);
  if (!rank) throw new Error(`Invalid rank in "${text}"`);
  return { rank, suit };
}

/** Parses a space-separated list, e.g. "Ah Kd 7c". */
export function parseCards(text: string): Card[] {
  return text.trim() === '' ? [] : text.trim().split(/\s+/).map(parseCard);
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit });
  return deck;
}

/** Returns a float in [0, 1). */
export type Rng = () => number;

/** Small, fast seeded PRNG for reproducible deals and tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cryptographically strong RNG for real play, falling back to Math.random. */
export function defaultRng(): Rng {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    return () => {
      c.getRandomValues(buf);
      return buf[0] / 4294967296;
    };
  }
  return Math.random;
}

/** Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
