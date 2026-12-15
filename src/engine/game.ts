import { type Card, type Rng, cardToString, createDeck, shuffle } from './cards';
import { type HandValue, compareHands, describeHand, evaluateHand } from './evaluator';

/**
 * No-limit Texas Hold'em table engine.
 *
 * Every function here is pure: it takes a GameState and returns a new one, so the
 * UI can keep history, the tests can replay hands, and nothing mutates behind React.
 */

export type Street = 'preflop' | 'flop' | 'turn' | 'river';
export type Phase = 'betting' | 'handOver' | 'gameOver';
export type BotStyle = 'careful' | 'balanced' | 'aggressive' | 'loose';

export interface SeatConfig {
  id: string;
  name: string;
  isHuman: boolean;
  style?: BotStyle;
}

export interface Player extends SeatConfig {
  chips: number;
  hole: Card[];
  /** Chips put in on the current street. */
  bet: number;
  /** Chips put in during the whole hand. */
  committed: number;
  folded: boolean;
  allIn: boolean;
  /** Has acted since the last full raise on this street. */
  hasActed: boolean;
  /** Was dealt into the current hand. */
  inHand: boolean;
  lastAction?: string;
}

export interface GameConfig {
  smallBlind: number;
  bigBlind: number;
}

export interface PotResult {
  amount: number;
  eligible: string[];
  winners: string[];
  /** True when only one player could win it, i.e. an uncalled bet returned. */
  uncontested: boolean;
}

export interface HandResult {
  showdown: boolean;
  pots: PotResult[];
  /** Best hand of every player who reached showdown. */
  hands: Record<string, HandValue>;
  /** Net chips each player received from the pots. */
  payouts: Record<string, number>;
}

export interface LogEntry {
  hand: number;
  street: Street | 'result';
  text: string;
}

export interface GameState {
  config: GameConfig;
  players: Player[];
  dealer: number;
  sbIndex: number;
  bbIndex: number;
  deck: Card[];
  board: Card[];
  street: Street;
  phase: Phase;
  toAct: number | null;
  currentBet: number;
  /** Size of the last full bet or raise on this street; the next raise must be at least this big. */
  minRaise: number;
  handNumber: number;
  log: LogEntry[];
  result: HandResult | null;
}

export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  /** Bet or raise so that the player's total bet on this street becomes `to`. */
  | { type: 'raise'; to: number };

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  /** True when there is no bet yet this street, so a raise is called a "bet". */
  isOpeningBet: boolean;
}

const clone = <T,>(v: T): T => structuredClone(v);

export function createGame(seats: SeatConfig[], startingChips: number, config: GameConfig): GameState {
  if (seats.length < 2 || seats.length > 9) throw new Error('A table needs 2 to 9 players');
  if (config.smallBlind <= 0 || config.bigBlind < config.smallBlind) throw new Error('Invalid blinds');
  return {
    config,
    players: seats.map((s) => ({
      ...s,
      chips: startingChips,
      hole: [],
      bet: 0,
      committed: 0,
      folded: false,
      allIn: false,
      hasActed: false,
      inHand: false,
    })),
    // The first startHand moves the button to seat 0.
    dealer: seats.length - 1,
    sbIndex: -1,
    bbIndex: -1,
    deck: [],
    board: [],
    street: 'preflop',
    phase: 'handOver',
    toAct: null,
    currentBet: 0,
    minRaise: config.bigBlind,
    handNumber: 0,
    log: [],
    result: null,
  };
}

function nextIndex(s: GameState, from: number, pred: (p: Player) => boolean): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k + n) % n;
    if (pred(s.players[i])) return i;
  }
  return -1;
}

export const isLive = (p: Player) => p.inHand && !p.folded;
const canAct = (p: Player) => isLive(p) && !p.allIn;

export function potTotal(s: GameState): number {
  return s.players.reduce((sum, p) => sum + p.committed, 0);
}

function log(s: GameState, text: string, street: LogEntry['street'] = s.street) {
  s.log.push({ hand: s.handNumber, street, text });
}

function commit(p: Player, amount: number) {
  const a = Math.min(amount, p.chips);
  p.chips -= a;
  p.bet += a;
  p.committed += a;
  if (p.chips === 0) p.allIn = true;
}

function needsToAct(s: GameState, p: Player): boolean {
  if (!canAct(p)) return false;
  const others = s.players.filter((o) => o !== p && canAct(o)).length;
  // Alone with chips and nothing to call: nobody is left to bet against.
  if (others === 0 && p.bet >= s.currentBet) return false;
  return !p.hasActed || p.bet < s.currentBet;
}

function findNextToAct(s: GameState, from: number): number | null {
  const i = nextIndex(s, from, (p) => needsToAct(s, p));
  return i === -1 ? null : i;
}

export function playersWithChips(s: GameState): Player[] {
  return s.players.filter((p) => p.chips > 0);
}

export function startHand(state: GameState, rng: Rng): GameState {
  if (state.phase === 'betting') throw new Error('The current hand is not finished');
  const s = clone(state);
  if (playersWithChips(s).length < 2) {
    s.phase = 'gameOver';
    return s;
  }
  s.handNumber += 1;
  for (const p of s.players) {
    Object.assign(p, { hole: [], bet: 0, committed: 0, folded: false, allIn: false, hasActed: false, inHand: p.chips > 0, lastAction: undefined });
  }
  s.board = [];
  s.result = null;
  s.street = 'preflop';
  s.phase = 'betting';

  s.dealer = nextIndex(s, s.dealer, (p) => p.inHand);
  const headsUp = s.players.filter((p) => p.inHand).length === 2;
  s.sbIndex = headsUp ? s.dealer : nextIndex(s, s.dealer, (p) => p.inHand);
  s.bbIndex = nextIndex(s, s.sbIndex, (p) => p.inHand);

  s.deck = shuffle(createDeck(), rng);
  for (let round = 0; round < 2; round++) {
    let i = s.dealer;
    do {
      i = nextIndex(s, i, (p) => p.inHand);
      s.players[i].hole.push(s.deck.pop()!);
    } while (i !== s.dealer);
  }

  log(s, `Hand #${s.handNumber}. ${s.players[s.dealer].name} has the dealer button.`);
  const sb = s.players[s.sbIndex];
  const bb = s.players[s.bbIndex];
  commit(sb, s.config.smallBlind);
  log(s, `${sb.name} posts the small blind of ${sb.bet}${sb.allIn ? ' and is all-in' : ''}.`);
  commit(bb, s.config.bigBlind);
  log(s, `${bb.name} posts the big blind of ${bb.bet}${bb.allIn ? ' and is all-in' : ''}.`);

  s.currentBet = s.config.bigBlind;
  s.minRaise = s.config.bigBlind;
  s.toAct = findNextToAct(s, s.bbIndex);
  if (s.toAct === null) endStreet(s);
  return s;
}

export function legalActions(s: GameState): LegalActions {
  if (s.phase !== 'betting' || s.toAct === null) {
    return { canFold: false, canCheck: false, canCall: false, callAmount: 0, canRaise: false, minRaiseTo: 0, maxRaiseTo: 0, isOpeningBet: false };
  }
  const p = s.players[s.toAct];
  const toCall = Math.max(0, s.currentBet - p.bet);
  const callAmount = Math.min(toCall, p.chips);
  const othersCanAct = s.players.some((o) => o !== p && canAct(o));
  const canRaise = p.chips > toCall && !p.hasActed && othersCanAct;
  const maxRaiseTo = p.bet + p.chips;
  let minRaiseTo = s.currentBet === 0 ? s.config.bigBlind : s.currentBet + s.minRaise;
  if (minRaiseTo > maxRaiseTo) minRaiseTo = maxRaiseTo;
  return {
    canFold: toCall > 0,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount,
    canRaise,
    minRaiseTo: canRaise ? minRaiseTo : 0,
    maxRaiseTo: canRaise ? maxRaiseTo : 0,
    isOpeningBet: s.currentBet === 0,
  };
}

export function applyAction(state: GameState, action: Action): GameState {
  if (state.phase !== 'betting' || state.toAct === null) throw new Error('No one is due to act');
  const legal = legalActions(state);
  const s = clone(state);
  const i = s.toAct!;
  const p = s.players[i];

  switch (action.type) {
    case 'fold': {
      if (!legal.canFold) throw new Error('Cannot fold when you can check');
      p.folded = true;
      p.lastAction = 'Fold';
      log(s, `${p.name} folds.`);
      break;
    }
    case 'check': {
      if (!legal.canCheck) throw new Error('Cannot check facing a bet');
      p.lastAction = 'Check';
      log(s, `${p.name} checks.`);
      break;
    }
    case 'call': {
      if (!legal.canCall) throw new Error('Nothing to call');
      commit(p, legal.callAmount);
      p.lastAction = p.allIn ? `All-in ${p.bet}` : `Call ${legal.callAmount}`;
      log(s, `${p.name} calls ${legal.callAmount}${p.allIn ? ' and is all-in' : ''}.`);
      break;
    }
    case 'raise': {
      if (!legal.canRaise) throw new Error('Raising is not allowed here');
      const to = Math.floor(action.to);
      if (to < legal.minRaiseTo || to > legal.maxRaiseTo) {
        throw new Error(`Raise must be between ${legal.minRaiseTo} and ${legal.maxRaiseTo}`);
      }
      const raiseSize = to - s.currentBet;
      commit(p, to - p.bet);
      if (raiseSize >= s.minRaise) {
        // A full raise re-opens the betting for everyone else.
        s.minRaise = raiseSize;
        for (const o of s.players) if (o !== p) o.hasActed = false;
      }
      s.currentBet = Math.max(s.currentBet, to);
      const verb = legal.isOpeningBet ? 'bets' : 'raises to';
      p.lastAction = p.allIn ? `All-in ${to}` : `${legal.isOpeningBet ? 'Bet' : 'Raise to'} ${to}`;
      log(s, `${p.name} ${verb} ${to}${p.allIn ? ' and is all-in' : ''}.`);
      break;
    }
  }
  p.hasActed = true;

  const live = s.players.filter(isLive);
  if (live.length === 1) {
    awardUncontested(s, live[0]);
    return s;
  }
  s.toAct = findNextToAct(s, i);
  if (s.toAct === null) endStreet(s);
  return s;
}

function dealBoard(s: GameState, count: number) {
  s.deck.pop(); // burn card
  for (let k = 0; k < count; k++) s.board.push(s.deck.pop()!);
}

const NEXT_STREET: Record<Street, { street: Street; cards: number } | null> = {
  preflop: { street: 'flop', cards: 3 },
  flop: { street: 'turn', cards: 1 },
  turn: { street: 'river', cards: 1 },
  river: null,
};

function endStreet(s: GameState) {
  while (true) {
    for (const p of s.players) {
      p.bet = 0;
      p.hasActed = false;
      if (!p.folded) p.lastAction = p.allIn ? 'All-in' : undefined;
    }
    s.currentBet = 0;
    s.minRaise = s.config.bigBlind;
    const next = NEXT_STREET[s.street];
    if (!next) {
      showdown(s);
      return;
    }
    s.street = next.street;
    dealBoard(s, next.cards);
    log(s, `${next.street[0].toUpperCase()}${next.street.slice(1)}: board is ${s.board.map(cardToString).join(' ')}.`);
    s.toAct = findNextToAct(s, s.dealer);
    // If fewer than two players can still bet, keep dealing until the river.
    if (s.toAct !== null) return;
  }
}

/** Splits the chips everyone put in into a main pot and side pots. */
export function buildPots(players: Player[]): { amount: number; eligible: string[] }[] {
  const live = players.filter(isLive);
  const levels = [...new Set(live.map((p) => p.committed))].sort((a, b) => a - b);
  const pots: { amount: number; eligible: string[] }[] = [];
  let prev = 0;
  for (const level of levels) {
    const amount = players.reduce((sum, p) => sum + Math.max(0, Math.min(p.committed, level) - prev), 0);
    const eligible = live.filter((p) => p.committed >= level).map((p) => p.id);
    if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Chips a folded player put in above every live player's total (cannot normally happen) go to the last pot.
  const leftover = players.reduce((sum, p) => sum + Math.max(0, p.committed - prev), 0);
  if (leftover > 0 && pots.length > 0) pots[pots.length - 1].amount += leftover;
  return pots;
}

function finishHand(s: GameState) {
  s.toAct = null;
  s.phase = playersWithChips(s).length < 2 ? 'gameOver' : 'handOver';
}

function awardUncontested(s: GameState, winner: Player) {
  const total = potTotal(s);
  winner.chips += total;
  s.result = {
    showdown: false,
    pots: [{ amount: total, eligible: [winner.id], winners: [winner.id], uncontested: true }],
    hands: {},
    payouts: { [winner.id]: total },
  };
  log(s, `Everyone else folded. ${winner.name} wins ${total} without showing.`, 'result');
  finishHand(s);
}

function showdown(s: GameState) {
  const live = s.players.filter(isLive);
  const hands: Record<string, HandValue> = {};
  for (const p of live) hands[p.id] = evaluateHand([...p.hole, ...s.board]);
  for (const p of live) log(s, `${p.name} shows ${describeHand(hands[p.id])}.`, 'result');

  // Order used to hand out odd chips: first seat left of the button gets them.
  const seatOrder: string[] = [];
  let i = s.dealer;
  for (let k = 0; k < s.players.length; k++) {
    i = (i + 1) % s.players.length;
    seatOrder.push(s.players[i].id);
  }

  const payouts: Record<string, number> = {};
  const pots: PotResult[] = buildPots(s.players).map((pot) => {
    let best: string[] = [];
    for (const id of pot.eligible) {
      if (best.length === 0) best = [id];
      else {
        const c = compareHands(hands[id], hands[best[0]]);
        if (c > 0) best = [id];
        else if (c === 0) best.push(id);
      }
    }
    best.sort((a, b) => seatOrder.indexOf(a) - seatOrder.indexOf(b));
    const share = Math.floor(pot.amount / best.length);
    let remainder = pot.amount - share * best.length;
    for (const id of best) {
      const won = share + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      payouts[id] = (payouts[id] ?? 0) + won;
      s.players.find((p) => p.id === id)!.chips += won;
    }
    return { ...pot, winners: best, uncontested: pot.eligible.length === 1 };
  });

  pots.forEach((pot, k) => {
    const label = pots.length === 1 ? 'the pot' : k === 0 ? 'the main pot' : `side pot ${k}`;
    const names = pot.winners.map((id) => s.players.find((p) => p.id === id)!.name);
    if (pot.uncontested) log(s, `${pot.amount} is returned to ${names[0]} (nobody else could match it).`, 'result');
    else if (names.length > 1) log(s, `${names.join(' and ')} split ${label} of ${pot.amount}.`, 'result');
    else log(s, `${names[0]} wins ${label} of ${pot.amount} with ${describeHand(hands[pot.winners[0]])}.`, 'result');
  });

  s.result = { showdown: true, pots, hands, payouts };
  finishHand(s);
}

export type PositionName = 'Dealer' | 'Small blind' | 'Big blind' | 'Early' | 'Middle' | 'Late';

/** Rough position of a seat for this hand, used by the coach. */
export function positionOf(s: GameState, index: number): PositionName {
  if (index === s.dealer) return 'Dealer';
  if (index === s.sbIndex) return 'Small blind';
  if (index === s.bbIndex) return 'Big blind';
  // Count seats acting after the blinds, up to the button.
  const order: number[] = [];
  let i = s.bbIndex;
  while (true) {
    i = nextIndex(s, i, (p) => p.inHand);
    if (i === s.dealer || i === -1) break;
    order.push(i);
  }
  const pos = order.indexOf(index);
  if (pos === -1) return 'Late';
  const fraction = (pos + 1) / (order.length + 1);
  return fraction <= 0.34 ? 'Early' : fraction <= 0.67 ? 'Middle' : 'Late';
}
