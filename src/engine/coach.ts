import { type Card, type Rng, cardId, createDeck } from './cards';
import { CATEGORY_NAMES, HandCategory, describeHand, evaluateHand, explainComparison } from './evaluator';
import { estimateEquity } from './equity';
import { type Action, type GameState, type LegalActions, type PositionName, isLive, legalActions, positionOf, potTotal } from './game';
import { type StartingTier, TIER_NOTES, describeStartingHand, startingTier } from './preflop';
import { isBettingHand, usesHoleCards } from './ranges';

export interface OutsGroup {
  category: HandCategory;
  name: string;
  cards: Card[];
}

export interface OutsInfo {
  count: number;
  groups: OutsGroup[];
  /** Exact chance of hitting at least one out by the river. */
  chance: number;
  /** The "rule of 2 and 4" estimate taught at the table. */
  ruleOfThumb: number;
  cardsToCome: number;
}

export type SuggestedMove = 'fold' | 'check' | 'call' | 'bet' | 'raise';

export interface Advice {
  street: GameState['street'];
  position: PositionName;
  startingHand: string;
  tier: StartingTier;
  tierNote: string;
  /** Best five-card hand right now (null before the flop). */
  madeHand: string | null;
  /** True when the made hand comes entirely from the shared cards, so everyone has it. */
  boardPlays: boolean;
  opponents: number;
  /** Chance to win against hands opponents would actually play this way. */
  equity: number;
  /** Chance to win against completely random cards, for comparison. */
  equityVsRandom: number;
  facingBet: boolean;
  pot: number;
  toCall: number;
  /** Share of the final pot you must put in; you need at least this much equity to call. */
  potOdds: number | null;
  outs: OutsInfo | null;
  move: SuggestedMove;
  /** For bet/raise: the total bet to make on this street. */
  amount?: number;
  headline: string;
  reasons: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** Cards still unseen that would lift your hand to a better category using your own cards. */
export function computeOuts(hole: readonly Card[], board: readonly Card[]): OutsInfo | null {
  if (board.length < 3 || board.length > 4) return null;
  const known = new Set([...hole, ...board].map(cardId));
  const unseen = createDeck().filter((c) => !known.has(cardId(c)));
  const current = evaluateHand([...hole, ...board]);
  const groups = new Map<HandCategory, Card[]>();
  for (const c of unseen) {
    const next = evaluateHand([...hole, ...board, c]);
    // Pairing a board card gives everyone that pair, so it is not a real out for two pair.
    const boardPairOnly = next.category === HandCategory.TwoPair && !hole.some((h) => h.rank === c.rank);
    if (next.category > current.category && usesHoleCards(next, hole) && !boardPairOnly) {
      const list = groups.get(next.category) ?? [];
      list.push(c);
      groups.set(next.category, list);
    }
  }
  const count = [...groups.values()].reduce((n, l) => n + l.length, 0);
  const cardsToCome = 5 - board.length;
  const chance = 1 - choose(unseen.length - count, cardsToCome) / choose(unseen.length, cardsToCome);
  return {
    count,
    groups: [...groups.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([category, cards]) => ({ category, name: CATEGORY_NAMES[category], cards })),
    chance,
    ruleOfThumb: Math.min(1, (count * (cardsToCome === 2 ? 4 : 2)) / 100),
    cardsToCome,
  };
}

function clampRaise(legal: LegalActions, to: number): number {
  return Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(to)));
}

/**
 * Looks at the decision facing `playerIndex` and suggests a move with plain-English reasons.
 * The logic is deliberately simple and explainable rather than optimal: hand strength,
 * position and pot odds, the three ideas a new player most needs.
 */
export function getAdvice(s: GameState, playerIndex: number, rng: Rng, iterations = 600): Advice {
  const p = s.players[playerIndex];
  const legal: LegalActions =
    s.toAct === playerIndex
      ? legalActions(s)
      : { canFold: false, canCheck: true, canCall: false, callAmount: 0, canRaise: false, minRaiseTo: 0, maxRaiseTo: 0, isOpeningBet: s.currentBet === 0 };
  const opponents = s.players.filter((o, i) => i !== playerIndex && isLive(o)).length;
  const pot = potTotal(s);
  const toCall = legal.callAmount;
  const facingBet = toCall > 0 && !(s.street === 'preflop' && s.currentBet <= s.config.bigBlind);
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : null;
  const bb = s.config.bigBlind;
  const position = positionOf(s, playerIndex);

  const random = estimateEquity(p.hole, s.board, opponents, iterations, rng);
  const ranged = facingBet
    ? estimateEquity(p.hole, s.board, opponents, iterations, rng, { opponentFilter: isBettingHand })
    : random;
  const equity = ranged.equity;

  const tier = startingTier(p.hole);
  const made = s.board.length >= 3 ? evaluateHand([...p.hole, ...s.board]) : null;
  const boardPlays = made !== null && made.category >= HandCategory.Pair && !usesHoleCards(made, p.hole);
  const outs = computeOuts(p.hole, s.board);

  const advice: Advice = {
    street: s.street,
    position,
    startingHand: describeStartingHand(p.hole),
    tier,
    tierNote: TIER_NOTES[tier],
    madeHand: made ? describeHand(made) : null,
    boardPlays,
    opponents,
    equity,
    equityVsRandom: random.equity,
    facingBet,
    pot,
    toCall,
    potOdds,
    outs,
    move: 'check',
    headline: '',
    reasons: [],
  };
  const reasons = advice.reasons;
  const setMove = (move: SuggestedMove, amount?: number) => {
    advice.move = move;
    advice.amount = amount;
  };
  const late = position === 'Late' || position === 'Dealer';

  if (s.street === 'preflop') {
    reasons.push(`${advice.startingHand} is ${TIER_NOTES[tier]}`);
    const raised = s.currentBet > bb;
    const openTo = clampRaise(legal, 3 * bb + Math.max(0, s.players.filter((o) => isLive(o) && o.bet === bb).length - 1) * bb);
    switch (tier) {
      case 'Premium':
        if (legal.canRaise) {
          setMove('raise', raised ? clampRaise(legal, s.currentBet * 3) : openTo);
          reasons.push(raised ? 'Re-raise to build the pot while you are likely ahead.' : 'Raise so weaker hands pay to see the flop.');
        } else setMove(toCall > 0 ? 'call' : 'check');
        break;
      case 'Strong':
        if (!raised && legal.canRaise) {
          setMove('raise', openTo);
          reasons.push('Nobody has raised yet, so raising takes the lead in the hand.');
        } else if (toCall > 0) {
          setMove('call');
          reasons.push('Someone raised, which shows strength. Calling keeps you in without risking too much.');
        } else setMove('check');
        break;
      case 'Playable':
        if (toCall === 0) setMove('check');
        else if (!raised && late && legal.canRaise) {
          setMove('raise', openTo);
          reasons.push('From a late seat, fewer players act after you, so you can raise more hands.');
        } else if (!raised || (potOdds !== null && equity >= potOdds)) {
          setMove('call');
          reasons.push(raised ? 'The price to call is fair for this hand.' : 'Calling the big blind is cheap here.');
        } else {
          setMove('fold');
          reasons.push('Facing a raise, this hand is behind too often to call.');
        }
        break;
      case 'Marginal':
        if (toCall === 0) setMove('check');
        else if (!raised && (late || position === 'Small blind')) {
          setMove('call');
          reasons.push('It costs little to see the flop from this seat.');
        } else {
          setMove('fold');
          reasons.push(late ? 'Facing a raise, this hand is not worth the price.' : 'From an early seat, too many players act after you.');
        }
        break;
      case 'Weak':
        if (toCall === 0) {
          setMove('check');
          reasons.push('You can see the flop for free, so check.');
        } else {
          setMove('fold');
          reasons.push('Folding weak hands before the flop saves chips for better spots.');
        }
        break;
    }
  } else {
    if (made) {
      reasons.push(
        boardPlays
          ? `Your best hand is ${advice.madeHand}, but it comes from the shared cards, so every player has at least that.`
          : `Your best hand is ${advice.madeHand}.`,
      );
    }
    if (outs && outs.count > 0) {
      const top = outs.groups[0];
      reasons.push(`You have ${outs.count} outs (${top.cards.length} make ${top.name.toLowerCase()}), about ${pct(outs.chance)} to improve by the river.`);
    }
    if (toCall === 0) {
      if (equity >= 0.6 && legal.canRaise) {
        setMove('bet', clampRaise(legal, (pot * 2) / 3));
        reasons.push(`You win about ${pct(equity)} of the time, so bet about two-thirds of the pot to get called by worse hands.`);
      } else if (outs && outs.count >= 8 && late && legal.canRaise && s.street !== 'river') {
        setMove('bet', clampRaise(legal, pot / 2));
        reasons.push('A half-pot bet with a big draw can win right away, and you still have outs if called.');
      } else {
        setMove('check');
        reasons.push(
          s.street === 'river'
            ? 'On the river, betting only makes sense if worse hands will call. Checking is safer.'
            : 'Checking gives you a free card and keeps the pot small.',
        );
      }
    } else {
      const need = potOdds ?? 0;
      reasons.push(`Calling ${toCall} into a pot of ${pot} means you need to win at least ${pct(need)} of the time.`);
      if (facingBet) {
        reasons.push(`Against hands that bet like this, you win about ${pct(equity)} (about ${pct(random.equity)} against random cards).`);
      } else {
        reasons.push(`You win about ${pct(equity)} of the time.`);
      }
      if (equity >= 0.7 && legal.canRaise) {
        setMove('raise', clampRaise(legal, s.currentBet * 2.5 + (pot - s.currentBet) * 0.5));
        reasons.push('You are a big favourite, so raise to win more chips.');
      } else if (equity >= need) {
        setMove('call');
        reasons.push(equity - need < 0.05 ? 'It is close, but the price is just about right.' : 'The price is right, so calling wins chips in the long run.');
      } else {
        setMove('fold');
        reasons.push('You would lose chips in the long run by calling, so folding is the disciplined play.');
      }
    }
  }

  advice.headline = headlineFor(advice);
  return advice;
}

function headlineFor(a: Advice): string {
  switch (a.move) {
    case 'fold':
      return 'Fold';
    case 'check':
      return 'Check';
    case 'call':
      return `Call ${a.toCall}`;
    case 'bet':
      return `Bet ${a.amount}`;
    case 'raise':
      return `Raise to ${a.amount}`;
  }
}

export type Verdict = 'good' | 'close' | 'costly';

export interface DecisionReview {
  hand: number;
  street: GameState['street'];
  did: string;
  suggested: string;
  verdict: Verdict;
  note: string;
}

const family = (a: Action, legal: LegalActions): SuggestedMove =>
  a.type === 'raise' ? (legal.isOpeningBet ? 'bet' : 'raise') : a.type;

/** Compares what the player did with what the coach suggested. */
export function reviewDecision(handNumber: number, advice: Advice, action: Action, legal: LegalActions): DecisionReview {
  const did = family(action, legal);
  const label =
    action.type === 'raise' ? `${legal.isOpeningBet ? 'Bet' : 'Raised to'} ${action.to}` : action.type === 'call' ? `Called ${legal.callAmount}` : action.type === 'fold' ? 'Folded' : 'Checked';
  const base = { hand: handNumber, street: advice.street, did: label, suggested: advice.headline };
  const aggressive = (m: SuggestedMove) => m === 'bet' || m === 'raise';
  const need = advice.potOdds ?? 0;

  if (did === advice.move || (aggressive(did) && aggressive(advice.move))) {
    return { ...base, verdict: 'good', note: 'Same as the coach suggested.' };
  }
  if (did === 'call' && advice.move === 'fold') {
    const gap = need - advice.equity;
    return {
      ...base,
      verdict: gap > 0.08 ? 'costly' : 'close',
      note: `You needed ${pct(need)} to call and had about ${pct(advice.equity)}.`,
    };
  }
  if (did === 'fold' && (advice.move === 'call' || aggressive(advice.move))) {
    const edge = advice.equity - need;
    return {
      ...base,
      verdict: edge > 0.1 || aggressive(advice.move) ? 'costly' : 'close',
      note: `You had about ${pct(advice.equity)} and needed only ${pct(need)}, so this fold gave up chips.`,
    };
  }
  if (aggressive(did) && (advice.move === 'check' || advice.move === 'call' || advice.move === 'fold')) {
    return {
      ...base,
      verdict: advice.move === 'fold' ? 'costly' : 'close',
      note: advice.move === 'fold' ? 'Raising a hand the coach would fold is a bluff. It can work, but it is risky.' : 'Betting here puts more chips at risk than the hand needs. Fine sometimes, as a bluff or for value.',
    };
  }
  // Passive with a hand worth betting.
  return { ...base, verdict: 'close', note: 'Playing passively is not a big mistake, but betting would likely have won more.' };
}

export interface ResultExplanation {
  headline: string;
  lines: string[];
}

/** Explains the finished hand from the point of view of `viewerId` (usually the human). */
export function explainResult(s: GameState, viewerId: string): ResultExplanation {
  const r = s.result;
  if (!r) return { headline: '', lines: [] };
  const name = (id: string) => (id === viewerId ? 'you' : s.players.find((p) => p.id === id)!.name);
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const contested = r.pots.filter((p) => !p.uncontested);
  const lines: string[] = [];

  if (!r.showdown) {
    const w = r.pots[0].winners[0];
    return {
      headline: `${cap(name(w))} ${w === viewerId ? 'win' : 'wins'} ${r.pots[0].amount} without a showdown`,
      lines: [
        'Everyone else folded, so no cards were shown. In poker you do not need the best hand if every other player gives up.',
      ],
    };
  }

  for (const [k, pot] of contested.entries()) {
    const label = contested.length === 1 ? 'the pot' : k === 0 ? 'the main pot' : `side pot ${k}`;
    const winners = pot.winners;
    const losers = pot.eligible.filter((id) => !winners.includes(id));
    if (winners.length > 1) {
      lines.push(`${winners.map((id) => cap(name(id))).join(' and ')} split ${label} (${pot.amount}) with the same hand: ${describeHand(r.hands[winners[0]])}.`);
    }
    for (const id of losers) {
      lines.push(cap(explainComparison(cap(name(winners[0])), r.hands[winners[0]], name(id), r.hands[id])));
    }
  }
  for (const pot of r.pots.filter((p) => p.uncontested)) {
    lines.push(`${pot.amount} went back to ${name(pot.winners[0])} because nobody else had enough chips to match that part of the bet.`);
  }
  const viewerHand = r.hands[viewerId];
  const viewer = s.players.find((p) => p.id === viewerId);
  if (viewerHand && viewer && !usesHoleCards(viewerHand, viewer.hole) && viewerHand.category >= HandCategory.Pair) {
    lines.push('Your best five cards came only from the shared board, so anyone still in the hand had that hand too.');
  }

  const main = contested[0] ?? r.pots[0];
  const winnerNames = main.winners.map((id) => cap(name(id)));
  const verb = main.winners.length > 1 ? 'split' : main.winners[0] === viewerId ? 'win' : 'wins';
  return { headline: `${winnerNames.join(' and ')} ${verb} ${main.winners.length > 1 ? 'the pot' : `with ${describeHand(r.hands[main.winners[0]])}`}`, lines };
}
