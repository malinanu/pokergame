import { describe, expect, it } from 'vitest';
import { cardId, createDeck, parseCards, seededRng } from './cards';
import { computeOuts, explainResult, getAdvice, reviewDecision } from './coach';
import { estimateEquity } from './equity';
import { HandCategory } from './evaluator';
import { type GameState, applyAction, createGame, legalActions, startHand } from './game';
import { chenScore, describeStartingHand, startingTier } from './preflop';
import { hasStrongDraw, isBettingHand } from './ranges';

describe('preflop hand strength (Chen formula)', () => {
  it.each([
    ['As Ad', 20],
    ['Ks Kd', 16],
    ['Qs Qd', 14],
    ['2s 2d', 5],
    ['As Ks', 12],
    ['As Kd', 10],
    ['Js Ts', 9],
    ['7s 2d', -1],
  ])('%s scores %d', (cards, score) => {
    expect(chenScore(parseCards(cards))).toBe(score);
  });

  it('names and tiers starting hands', () => {
    expect(describeStartingHand(parseCards('9h Ah'))).toBe('Ace-Nine suited');
    expect(describeStartingHand(parseCards('7c 7d'))).toBe('Pocket Sevens');
    expect(startingTier(parseCards('As Ad'))).toBe('Premium');
    expect(startingTier(parseCards('7s 2d'))).toBe('Weak');
  });
});

describe('outs', () => {
  it('counts nine outs for a flush draw on the flop', () => {
    const outs = computeOuts(parseCards('Ah 9h'), parseCards('Kh 7h 2c'))!;
    const flush = outs.groups.find((g) => g.category === HandCategory.Flush)!;
    expect(flush.cards).toHaveLength(9);
    expect(outs.cardsToCome).toBe(2);
  });

  it('counts eight outs for an open-ended straight draw', () => {
    const outs = computeOuts(parseCards('9c 8d'), parseCards('7s 6h 2c Kd'))!;
    const straight = outs.groups.find((g) => g.category === HandCategory.Straight)!;
    expect(straight.cards).toHaveLength(8);
    // One card to come: about 8 of 46.
    expect(outs.ruleOfThumb).toBeCloseTo(0.16 + (outs.count - 8) * 0.02, 5);
  });

  it('does not count cards that only pair the board as two-pair outs', () => {
    const outs = computeOuts(parseCards('As 6d'), parseCards('Ah 8h Qc'))!;
    const twoPair = outs.groups.find((g) => g.category === HandCategory.TwoPair)!;
    expect(twoPair.cards.map((c) => c.rank)).toEqual([6, 6, 6]);
    expect(outs.count).toBe(5);
  });

  it('gives no outs before the flop or on the river', () => {
    expect(computeOuts(parseCards('Ah 9h'), [])).toBeNull();
    expect(computeOuts(parseCards('Ah 9h'), parseCards('Kh 7h 2c 3d 4s'))).toBeNull();
  });
});

describe('ranges', () => {
  it('treats pairs that use a hole card and strong draws as betting hands', () => {
    expect(isBettingHand(parseCards('Kc Jd'), parseCards('Kh 7h 2c'))).toBe(true);
    expect(isBettingHand(parseCards('Ah 9h'), parseCards('Kh 7h 2c'))).toBe(true); // flush draw
    expect(isBettingHand(parseCards('3c 4d'), parseCards('Kh 7h 2c'))).toBe(false);
    // Pair on the board only does not count.
    expect(isBettingHand(parseCards('3c 4d'), parseCards('Kh Kd 9c Ts'))).toBe(false);
    expect(hasStrongDraw(parseCards('9c 8d'), parseCards('7s 6h 2c'))).toBe(true);
  });
});

describe('equity', () => {
  it('pocket Aces win about 85% against one random hand', () => {
    const e = estimateEquity(parseCards('As Ad'), [], 1, 4000, seededRng(1));
    expect(e.equity).toBeGreaterThan(0.81);
    expect(e.equity).toBeLessThan(0.89);
  });

  it('a made royal flush always wins', () => {
    const e = estimateEquity(parseCards('Ah Kh'), parseCards('Qh Jh Th 2c 3d'), 3, 200, seededRng(2));
    expect(e.equity).toBe(1);
  });

  it('narrowing opponents to betting hands lowers a weak hand\'s equity', () => {
    const hole = parseCards('Ac 4d');
    const board = parseCards('Kh 7h 2c');
    const random = estimateEquity(hole, board, 1, 3000, seededRng(3)).equity;
    const ranged = estimateEquity(hole, board, 1, 3000, seededRng(3), { opponentFilter: isBettingHand }).equity;
    expect(ranged).toBeLessThan(random - 0.1);
  });
});

function table(): GameState {
  return createGame(
    [
      { id: 'you', name: 'You', isHuman: true },
      { id: 'b1', name: 'Nora', isHuman: false, style: 'careful' },
      { id: 'b2', name: 'Vik', isHuman: false, style: 'aggressive' },
    ],
    1000,
    { smallBlind: 10, bigBlind: 20 },
  );
}

function withHole(s: GameState, index: number, cards: string): GameState {
  const next = structuredClone(s);
  const hole = parseCards(cards);
  const ids = new Set(hole.map(cardId));
  // Swap the wanted cards out of wherever they are.
  for (const p of next.players) p.hole = p.hole.filter((c) => !ids.has(cardId(c)));
  next.deck = next.deck.filter((c) => !ids.has(cardId(c)));
  const spare = createDeck().filter((c) => !ids.has(cardId(c)) && !next.players.some((p) => p.hole.some((h) => cardId(h) === cardId(c))) && !next.deck.some((d) => cardId(d) === cardId(c)));
  for (const p of next.players) while (p.hole.length < 2) p.hole.push(spare.pop()!);
  next.players[index].hole = hole;
  return next;
}

describe('getAdvice', () => {
  it('suggests raising pocket Aces before the flop', () => {
    let s = startHand(table(), seededRng(4));
    s = withHole(s, s.toAct!, 'As Ad');
    const a = getAdvice(s, s.toAct!, seededRng(5), 300);
    expect(a.move).toBe('raise');
    expect(a.amount).toBe(60);
    expect(a.tier).toBe('Premium');
  });

  it('suggests folding 7-2 offsuit facing a bet', () => {
    let s = startHand(table(), seededRng(6));
    s = withHole(s, s.toAct!, '7s 2d');
    const a = getAdvice(s, s.toAct!, seededRng(7), 300);
    expect(a.move).toBe('fold');
    expect(a.reasons.join(' ')).toMatch(/weak/i);
  });

  it('works out pot odds', () => {
    let s = startHand(table(), seededRng(8));
    s = applyAction(s, { type: 'raise', to: 60 });
    const i = s.toAct!;
    const a = getAdvice(s, i, seededRng(9), 200);
    // Pot is 10 + 20 + 60 = 90 and the small blind must add 50.
    expect(a.toCall).toBe(50);
    expect(a.potOdds).toBeCloseTo(50 / 140, 5);
  });
});

describe('reviewDecision', () => {
  it('marks matching moves as good and loose calls as costly', () => {
    let s = startHand(table(), seededRng(10));
    s = applyAction(s, { type: 'raise', to: 200 });
    s = withHole(s, s.toAct!, '7s 2d');
    const legal = legalActions(s);
    const advice = getAdvice(s, s.toAct!, seededRng(11), 300);
    expect(advice.move).toBe('fold');
    expect(reviewDecision(1, advice, { type: 'fold' }, legal).verdict).toBe('good');
    expect(reviewDecision(1, advice, { type: 'call' }, legal).verdict).toBe('costly');
  });
});

describe('explainResult', () => {
  it('explains a win without a showdown', () => {
    let s = startHand(table(), seededRng(12));
    s = applyAction(s, { type: 'fold' });
    s = applyAction(s, { type: 'fold' });
    const e = explainResult(s, 'you');
    expect(e.headline).toMatch(/without a showdown/);
  });

  it('explains why one hand beat another at showdown', () => {
    let s = startHand(table(), seededRng(13));
    while (s.phase === 'betting') s = applyAction(s, legalActions(s).canCheck ? { type: 'check' } : { type: 'call' });
    const e = explainResult(s, 'you');
    expect(e.headline.length).toBeGreaterThan(0);
    expect(e.lines.length).toBeGreaterThan(0);
  });
});
