import type { Rng } from './cards';
import { estimateEquity } from './equity';
import { type Action, type BotStyle, type GameState, isLive, legalActions, potTotal } from './game';
import { chenScore } from './preflop';
import { isBettingHand } from './ranges';

interface StyleProfile {
  /** Minimum Chen score to play a hand before the flop. */
  playThreshold: number;
  /** Chen score needed to raise before the flop. */
  raiseThreshold: number;
  /** How readily the bot bets and raises (0..1). */
  aggression: number;
  /** Chance of betting or raising without a good hand. */
  bluff: number;
  /** Extra equity the bot is willing to give up when calling (negative = tighter). */
  callSlack: number;
}

export const STYLE_PROFILES: Record<BotStyle, StyleProfile> = {
  careful: { playThreshold: 8, raiseThreshold: 11, aggression: 0.3, bluff: 0.02, callSlack: -0.04 },
  balanced: { playThreshold: 6, raiseThreshold: 9, aggression: 0.5, bluff: 0.06, callSlack: 0 },
  aggressive: { playThreshold: 6, raiseThreshold: 8, aggression: 0.8, bluff: 0.14, callSlack: 0.02 },
  loose: { playThreshold: 3, raiseThreshold: 10, aggression: 0.4, bluff: 0.08, callSlack: 0.08 },
};

export const STYLE_LABELS: Record<BotStyle, string> = {
  careful: 'careful',
  balanced: 'balanced',
  aggressive: 'aggressive',
  loose: 'loose',
};

/** Picks an action for the computer player whose turn it is. */
export function decideBotAction(s: GameState, rng: Rng, iterations = 250): Action {
  if (s.toAct === null) throw new Error('No one is due to act');
  const p = s.players[s.toAct];
  const style = STYLE_PROFILES[p.style ?? 'balanced'];
  const legal = legalActions(s);
  const pot = potTotal(s);
  const toCall = legal.callAmount;
  const bb = s.config.bigBlind;
  const opponents = s.players.filter((o) => o !== p && isLive(o)).length;

  const raiseTo = (target: number): Action => ({
    type: 'raise',
    to: Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(target / bb) * bb || legal.minRaiseTo)),
  });
  const passive = (): Action => (legal.canCheck ? { type: 'check' } : { type: 'fold' });

  if (s.street === 'preflop') {
    const chen = chenScore(p.hole);
    const raised = s.currentBet > bb;
    const priceInBB = toCall / bb;
    if (legal.canRaise && (chen >= style.raiseThreshold + (raised ? 2 : 0) || rng() < style.bluff / 2)) {
      if (rng() < 0.4 + style.aggression * 0.6) return raiseTo(raised ? s.currentBet * 3 : 3 * bb);
    }
    if (toCall === 0) return { type: 'check' };
    const required = style.playThreshold + (raised ? Math.min(4, priceInBB / 2) : 0);
    if (chen >= required) return { type: 'call' };
    // Short-stacked all-ins and tiny prices: call a bit wider.
    if (toCall <= bb / 2 && chen >= style.playThreshold - 2) return { type: 'call' };
    return passive();
  }

  const facingBet = toCall > 0;
  const equity = estimateEquity(p.hole, s.board, opponents, iterations, rng, facingBet ? { opponentFilter: isBettingHand } : {}).equity;
  const fairShare = 1 / (opponents + 1);
  const strength = equity / fairShare; // 1.0 = average hand at this table

  if (!facingBet) {
    const valueBet = strength > 1.45 - style.aggression * 0.25;
    const bluff = rng() < style.bluff && s.street !== 'river';
    if (legal.canRaise && (valueBet || bluff) && rng() < 0.5 + style.aggression * 0.5) {
      const size = pot * (0.45 + 0.35 * rng());
      return raiseTo(size);
    }
    return { type: 'check' };
  }

  const potOdds = toCall / (pot + toCall);
  if (legal.canRaise && equity > 0.72 - style.aggression * 0.08 && rng() < 0.3 + style.aggression * 0.5) {
    return raiseTo(s.currentBet * 2.5 + pot * 0.3);
  }
  if (equity + style.callSlack >= potOdds) return { type: 'call' };
  if (legal.canRaise && rng() < style.bluff / 3 && s.street !== 'river') return raiseTo(s.currentBet * 2.5);
  return { type: 'fold' };
}
