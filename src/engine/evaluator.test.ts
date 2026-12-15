import { describe, expect, it } from 'vitest';
import { parseCards } from './cards';
import { HandCategory, compareHands, describeHand, evaluateHand, explainComparison } from './evaluator';

const ev = (s: string) => evaluateHand(parseCards(s));

describe('evaluateHand: categories', () => {
  it.each([
    ['Ah Kh Qh Jh Th 2c 3d', HandCategory.StraightFlush, 'Royal flush'],
    ['9s 8s 7s 6s 5s Ah Ad', HandCategory.StraightFlush, 'Straight flush, Nine-high'],
    ['As 2s 3s 4s 5s Kd Qd', HandCategory.StraightFlush, 'Straight flush, Five-high'],
    ['9s 9h 9d 9c Kd 2c 3c', HandCategory.FourOfAKind, 'Four of a kind, Nines'],
    ['Qs Qh Qd 4c 4s 2d 7h', HandCategory.FullHouse, 'Full house, Queens full of Fours'],
    ['Ad Jd 8d 6d 2d Ks Kc', HandCategory.Flush, 'Flush, Ace-high'],
    ['9c 8d 7s 6h 5c Kd 2s', HandCategory.Straight, 'Straight, Nine-high'],
    ['Ac 2d 3s 4h 5c Kd 9s', HandCategory.Straight, 'Straight, Five-high'],
    ['Ac Kd Qs Jh Tc 2d 3s', HandCategory.Straight, 'Straight, Ace-high'],
    ['7s 7h 7d Kc 2s 9d 4h', HandCategory.ThreeOfAKind, 'Three of a kind, Sevens'],
    ['Js Jd 5c 5h Ad 2s 3c', HandCategory.TwoPair, 'Two pair, Jacks and Fives'],
    ['Th Tc Ks 8d 3c 2h 4s', HandCategory.Pair, 'Pair of Tens'],
    ['As Qd 9h 6c 3s 2d 4h', HandCategory.HighCard, 'Ace-high'],
  ])('%s is %s', (cards, category, name) => {
    const h = ev(cards);
    expect(h.category).toBe(category);
    expect(describeHand(h)).toBe(name);
    expect(h.cards).toHaveLength(5);
  });

  it('works with exactly five cards', () => {
    expect(ev('2c 3d 4h 5s 7c').category).toBe(HandCategory.HighCard);
  });

  it('rejects too few or too many cards', () => {
    expect(() => ev('2c 3d 4h 5s')).toThrow();
    expect(() => ev('2c 3d 4h 5s 6c 7c 8c 9c')).toThrow();
  });
});

describe('evaluateHand: picking the best five', () => {
  it('takes the highest five cards of a six-card flush', () => {
    const h = ev('Ah 9h 7h 5h 3h 2h Kd');
    expect(h.tiebreak).toEqual([14, 9, 7, 5, 3]);
  });

  it('makes a full house from two sets of three', () => {
    const h = ev('8s 8h 8d 4c 4s 4d Ah');
    expect(h.category).toBe(HandCategory.FullHouse);
    expect(h.tiebreak).toEqual([8, 4]);
  });

  it('uses the best kicker with three pairs', () => {
    const h = ev('Ks Kd 9c 9h 4s 4d 2c');
    expect(h.category).toBe(HandCategory.TwoPair);
    expect(h.tiebreak).toEqual([13, 9, 4]);
  });

  it('prefers a straight flush over a higher plain flush', () => {
    const h = ev('9h 8h 7h 6h 5h Ah Kh');
    expect(h.category).toBe(HandCategory.StraightFlush);
  });

  it('prefers four of a kind over a flush on the same board', () => {
    expect(ev('Ks Kh Kd Kc 2c 5c 9c').category).toBe(HandCategory.FourOfAKind);
  });

  it('does not wrap straights around the Ace', () => {
    expect(ev('Qc Kd Ah 2s 3c 8d 9h').category).toBe(HandCategory.HighCard);
  });
});

describe('compareHands', () => {
  it('ranks categories in order', () => {
    const order = [
      'As Qd 9h 6c 3s 2d 4h',
      'Th Tc Ks 8d 3c 2h 4s',
      'Js Jd 5c 5h Ad 2s 3c',
      '7s 7h 7d Kc 2s 9d 4h',
      '9c 8d 7s 6h 5c Kd 2s',
      'Ad Jd 8d 6d 2d Ks Kc',
      'Qs Qh Qd 4c 4s 2d 7h',
      '9s 9h 9d 9c Kd 2c 3c',
      '9s 8s 7s 6s 5s Ah Ad',
    ].map(ev);
    for (let i = 1; i < order.length; i++) expect(compareHands(order[i], order[i - 1])).toBeGreaterThan(0);
  });

  it('breaks pair ties with the kicker', () => {
    expect(compareHands(ev('Ah Ad Kc 7s 4d'), ev('As Ac Qc 7d 4h'))).toBeGreaterThan(0);
  });

  it('the wheel is the lowest straight', () => {
    expect(compareHands(ev('6c 5d 4s 3h 2c'), ev('5c 4d 3s 2h Ac'))).toBeGreaterThan(0);
  });

  it('identical five-card hands tie regardless of suits', () => {
    expect(compareHands(ev('Ah Kd Qc Js 9h'), ev('As Kc Qd Jh 9c'))).toBe(0);
  });

  it('full house: the three-of-a-kind part decides first', () => {
    expect(compareHands(ev('3s 3h 3d 2c 2s'), ev('2h 2d 2s Ac Ad'))).toBeGreaterThan(0);
  });
});

describe('explainComparison', () => {
  it('explains a category win', () => {
    const text = explainComparison('Vik', ev('Kc Jd Kh 7h 2c Qs 7d'), 'you', ev('Ah 9h Kh 7h 2c Qs 7d'));
    expect(text).toContain('two pair ranks above one pair');
  });

  it('explains a kicker win', () => {
    const text = explainComparison('Nora', ev('Ah Kd Ac 7s 4d'), 'you', ev('As Qc Ad 7d 4h'));
    expect(text).toBe("Both have one pair, but Nora's kicker (King) is higher than yours (Queen).");
  });

  it('explains a split', () => {
    expect(explainComparison('A', ev('Ah Kd Qc Js 9h'), 'B', ev('As Kc Qd Jh 9c'))).toContain('split the pot');
  });
});
