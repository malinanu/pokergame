import { describe, expect, it } from 'vitest';
import { type Card, cardId, createDeck, parseCards, seededRng } from './cards';
import { decideBotAction } from './bots';
import {
  type BotStyle,
  type GameState,
  applyAction,
  buildPots,
  createGame,
  legalActions,
  potTotal,
  startHand,
} from './game';

const STYLES: BotStyle[] = ['careful', 'balanced', 'aggressive', 'loose'];

function newGame(n: number, chips = 1000): GameState {
  const seats = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    isHuman: i === 0,
    style: STYLES[i % STYLES.length],
  }));
  return createGame(seats, chips, { smallBlind: 10, bigBlind: 20 });
}

const totalChips = (s: GameState) => s.players.reduce((sum, p) => sum + p.chips + p.committed, 0);
const chipsOnly = (s: GameState) => s.players.reduce((sum, p) => sum + p.chips, 0);

/**
 * Gives each player fixed hole cards and fixes the board that will be dealt.
 * Must be called right after startHand, before any action.
 */
function rig(s: GameState, holes: string[], board: string): GameState {
  const next = structuredClone(s);
  const used = new Set<number>();
  next.players.forEach((p, i) => {
    if (!p.inHand) return;
    p.hole = parseCards(holes[i]);
    p.hole.forEach((c) => used.add(cardId(c)));
  });
  const boardCards = parseCards(board);
  boardCards.forEach((c) => used.add(cardId(c)));
  const filler = createDeck().filter((c) => !used.has(cardId(c)));
  const burn = () => filler.pop()!;
  const order: Card[] = [burn(), ...boardCards.slice(0, 3), burn(), boardCards[3], burn(), boardCards[4]];
  next.deck = [...filler, ...order.reverse()];
  return next;
}

describe('starting a hand', () => {
  it('posts blinds and starts action left of the big blind (3 players)', () => {
    const s = startHand(newGame(3), seededRng(1));
    expect(s.dealer).toBe(0);
    expect(s.sbIndex).toBe(1);
    expect(s.bbIndex).toBe(2);
    expect(s.players[1].bet).toBe(10);
    expect(s.players[2].bet).toBe(20);
    expect(s.toAct).toBe(0);
    expect(potTotal(s)).toBe(30);
    expect(s.players.every((p) => p.hole.length === 2)).toBe(true);
    expect(totalChips(s)).toBe(3000);
  });

  it('heads-up: the dealer posts the small blind and acts first before the flop, last after', () => {
    let s = startHand(newGame(2), seededRng(2));
    expect(s.sbIndex).toBe(s.dealer);
    expect(s.toAct).toBe(s.dealer);
    s = applyAction(s, { type: 'call' });
    expect(s.toAct).toBe(s.bbIndex); // big blind option
    s = applyAction(s, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.board).toHaveLength(3);
    expect(s.toAct).toBe(s.bbIndex);
  });

  it('moves the button each hand and deals 52 distinct cards', () => {
    let s = startHand(newGame(4), seededRng(3));
    const seen = new Set([...s.deck, ...s.players.flatMap((p) => p.hole)].map(cardId));
    expect(seen.size).toBe(52);
    const firstDealer = s.dealer;
    while (s.phase === 'betting') s = applyAction(s, legalActions(s).canCheck ? { type: 'check' } : { type: 'fold' });
    s = startHand(s, seededRng(4));
    expect(s.dealer).toBe((firstDealer + 1) % 4);
  });
});

describe('betting rules', () => {
  it('everyone folding to the big blind gives them the pot without a showdown', () => {
    let s = startHand(newGame(3), seededRng(5));
    s = applyAction(s, { type: 'fold' });
    s = applyAction(s, { type: 'fold' });
    expect(s.phase).toBe('handOver');
    expect(s.result?.showdown).toBe(false);
    expect(s.players[2].chips).toBe(1010);
    expect(chipsOnly(s)).toBe(3000);
  });

  it('gives the big blind an option when everyone just calls', () => {
    let s = startHand(newGame(3), seededRng(6));
    s = applyAction(s, { type: 'call' });
    s = applyAction(s, { type: 'call' });
    expect(s.street).toBe('preflop');
    expect(s.toAct).toBe(2);
    const legal = legalActions(s);
    expect(legal.canCheck).toBe(true);
    expect(legal.canRaise).toBe(true);
  });

  it('enforces the minimum raise', () => {
    let s = startHand(newGame(3), seededRng(7));
    expect(legalActions(s).minRaiseTo).toBe(40);
    expect(() => applyAction(s, { type: 'raise', to: 30 })).toThrow();
    s = applyAction(s, { type: 'raise', to: 100 }); // raise of 80
    expect(legalActions(s).minRaiseTo).toBe(180);
  });

  it('rejects illegal actions', () => {
    const s = startHand(newGame(3), seededRng(8));
    expect(() => applyAction(s, { type: 'check' })).toThrow();
    expect(() => applyAction(s, { type: 'raise', to: 5000 })).toThrow();
  });

  it('a short all-in raise does not re-open betting for players who already acted', () => {
    let s = newGame(3);
    s.players[2].chips = 150;
    s = startHand(s, seededRng(9));
    // p0 (dealer) acts first preflop; everyone calls/checks to the flop.
    s = applyAction(s, { type: 'call' });
    s = applyAction(s, { type: 'call' });
    s = applyAction(s, { type: 'check' });
    expect(s.street).toBe('flop');
    // Flop order: p1, p2, p0.
    expect(s.toAct).toBe(1);
    s = applyAction(s, { type: 'raise', to: 100 }); // p1 bets 100
    expect(s.toAct).toBe(2);
    s = applyAction(s, { type: 'raise', to: 130 }); // p2 all-in for 130: only 30 more
    expect(s.players[2].allIn).toBe(true);
    expect(s.toAct).toBe(0);
    expect(legalActions(s).canRaise).toBe(true); // p0 has not acted yet
    s = applyAction(s, { type: 'call' });
    expect(s.toAct).toBe(1);
    const legal = legalActions(s);
    expect(legal.canCall).toBe(true);
    expect(legal.callAmount).toBe(30);
    expect(legal.canRaise).toBe(false);
  });

  it('runs out the board when everyone is all-in', () => {
    let s = startHand(newGame(2), seededRng(10));
    s = applyAction(s, { type: 'raise', to: 1000 });
    s = applyAction(s, { type: 'call' });
    expect(s.board).toHaveLength(5);
    expect(s.phase === 'handOver' || s.phase === 'gameOver').toBe(true);
    expect(s.result?.showdown).toBe(true);
    expect(chipsOnly(s)).toBe(2000);
  });
});

describe('showdown and pots', () => {
  it('builds a main pot and a side pot from different stack sizes', () => {
    let s = newGame(3);
    s.players[0].chips = 100;
    s.players[1].chips = 300;
    s.players[2].chips = 300;
    s = startHand(s, seededRng(11));
    // p0 has the best hand, p1 second, p2 worst.
    s = rig(s, ['As Ad', 'Ks Kd', '7c 2h'], 'Qh 9c 5s 3d Jh');
    s = applyAction(s, { type: 'raise', to: 100 }); // p0 all-in
    s = applyAction(s, { type: 'raise', to: 300 }); // p1 all-in
    s = applyAction(s, { type: 'call' }); // p2 calls all-in
    expect(s.result?.showdown).toBe(true);
    const pots = s.result!.pots;
    expect(pots.map((p) => p.amount)).toEqual([300, 400]);
    expect(pots[0].winners).toEqual(['p0']);
    expect(pots[1].winners).toEqual(['p1']);
    expect(s.players.map((p) => p.chips)).toEqual([300, 400, 0]);
  });

  it('returns an uncalled part of a bet', () => {
    let s = newGame(2);
    s.players[1].chips = 300;
    s = startHand(s, seededRng(12));
    s = rig(s, ['7c 2h', 'As Ad'], 'Qh 9c 5s 3d Jh');
    s = applyAction(s, { type: 'raise', to: 1000 });
    s = applyAction(s, { type: 'call' }); // 300 all-in
    const r = s.result!;
    expect(r.pots).toHaveLength(2);
    expect(r.pots[1]).toMatchObject({ amount: 700, uncontested: true, winners: ['p0'] });
    expect(s.players[1].chips).toBe(600);
    expect(s.players[0].chips).toBe(700);
  });

  it('splits a tied pot and gives the odd chip to the first seat left of the button', () => {
    let s = newGame(3);
    s = startHand(s, seededRng(13));
    // Board plays for both p1 and p2: a straight on the board.
    s = rig(s, ['2c 3c', '4d 4h', '4s 4c'], 'Ts Jd Qh Kc Ah');
    s = applyAction(s, { type: 'raise', to: 45 }); // p0
    s = applyAction(s, { type: 'call' }); // p1
    s = applyAction(s, { type: 'call' }); // p2
    expect(s.street).toBe('flop');
    s = applyAction(s, { type: 'raise', to: 20 }); // p1 bets 20
    s = applyAction(s, { type: 'call' }); // p2
    s = applyAction(s, { type: 'fold' }); // p0
    for (let k = 0; k < 4; k++) s = applyAction(s, { type: 'check' }); // turn and river
    const r = s.result!;
    expect(r.pots).toHaveLength(1);
    expect(r.pots[0].amount).toBe(175);
    expect(r.pots[0].winners).toEqual(['p1', 'p2']);
    expect(r.payouts).toEqual({ p1: 88, p2: 87 });
    expect(s.players.map((p) => p.chips)).toEqual([955, 1023, 1022]);
  });

  it('buildPots ignores folded players for eligibility but counts their chips', () => {
    const base = newGame(3).players;
    const players = base.map((p, i) => ({ ...p, inHand: true, committed: [50, 200, 200][i], folded: i === 0 }));
    const pots = buildPots(players);
    expect(pots).toEqual([{ amount: 450, eligible: ['p1', 'p2'] }]);
  });
});

describe('long random sessions', () => {
  it('bots play hundreds of hands without breaking the rules or losing chips', () => {
    for (const seed of [21, 22, 23]) {
      const rng = seededRng(seed);
      let s = newGame(6, 500);
      const start = totalChips(s);
      for (let hand = 0; hand < 120 && s.phase !== 'gameOver'; hand++) {
        s = startHand(s, rng);
        let guard = 0;
        while (s.phase === 'betting') {
          s = applyAction(s, decideBotAction(s, rng, 40));
          if (s.phase === 'betting') expect(totalChips(s)).toBe(start);
          if (++guard > 500) throw new Error('hand did not finish');
        }
        expect(chipsOnly(s)).toBe(start);
        expect(s.players.every((p) => p.chips >= 0)).toBe(true);
      }
    }
  });
});
