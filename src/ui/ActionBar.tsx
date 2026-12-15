import { useEffect, useState } from 'react';
import type { Action, GameState, LegalActions } from '../engine/game';
import { potTotal } from '../engine/game';

interface Props {
  game: GameState;
  legal: LegalActions;
  onAct: (a: Action) => void;
  /** Pre-fills the bet size with the coach's suggestion when there is one. */
  suggestedRaise?: number;
}

export function ActionBar({ game, legal, onAct, suggestedRaise }: Props) {
  const [raiseTo, setRaiseTo] = useState(legal.minRaiseTo);

  useEffect(() => {
    setRaiseTo(suggestedRaise && suggestedRaise >= legal.minRaiseTo && suggestedRaise <= legal.maxRaiseTo ? suggestedRaise : legal.minRaiseTo);
  }, [legal.minRaiseTo, legal.maxRaiseTo, suggestedRaise]);

  const pot = potTotal(game);
  const verb = legal.isOpeningBet ? 'Bet' : 'Raise to';
  const clamp = (v: number) => Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(v)));
  // A "pot-sized" raise: call first, then raise by the size of the pot after the call.
  const potRaise = (fraction: number) => clamp(game.currentBet + fraction * (pot + legal.callAmount));
  const presets: [string, number][] = [
    ['Min', legal.minRaiseTo],
    ['½ pot', potRaise(0.5)],
    ['¾ pot', potRaise(0.75)],
    ['Pot', potRaise(1)],
    ['All-in', legal.maxRaiseTo],
  ];
  const allIn = raiseTo >= legal.maxRaiseTo;

  return (
    <div className="action-bar" role="group" aria-label="Your move">
      {legal.canFold && (
        <button className="btn btn-ghost" onClick={() => onAct({ type: 'fold' })}>
          Fold
        </button>
      )}
      {legal.canCheck && (
        <button className="btn btn-outline" onClick={() => onAct({ type: 'check' })}>
          Check
        </button>
      )}
      {legal.canCall && (
        <button className="btn btn-outline" onClick={() => onAct({ type: 'call' })}>
          Call {legal.callAmount}
          {legal.callAmount < game.currentBet - game.players[game.toAct!].bet ? ' (all-in)' : ''}
        </button>
      )}
      {legal.canRaise && (
        <>
          <div className="raise-control">
            <label htmlFor="raise-amount">
              {verb} <strong>{raiseTo}</strong>{' '}
              <span className="muted">
                (min {legal.minRaiseTo}, max {legal.maxRaiseTo})
              </span>
            </label>
            <input
              id="raise-amount"
              type="range"
              min={legal.minRaiseTo}
              max={legal.maxRaiseTo}
              step={1}
              value={raiseTo}
              onChange={(e) => setRaiseTo(clamp(Number(e.target.value)))}
            />
            <div className="presets">
              {presets.map(([label, value]) => (
                <button key={label} className="btn btn-chip" onClick={() => setRaiseTo(value)} aria-pressed={raiseTo === value}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => onAct({ type: 'raise', to: raiseTo })}>
            {allIn ? `All-in ${raiseTo}` : `${verb} ${raiseTo}`}
          </button>
        </>
      )}
    </div>
  );
}
