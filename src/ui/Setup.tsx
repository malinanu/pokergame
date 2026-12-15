import { useState } from 'react';
import type { Settings } from './useGame';

interface Props {
  initial: Settings;
  onStart: (s: Settings) => void;
  onLearn: () => void;
}

const BLINDS: [number, number][] = [
  [5, 10],
  [10, 20],
  [25, 50],
];

export function Setup({ initial, onStart, onLearn }: Props) {
  const [s, setS] = useState<Settings>(initial);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((prev) => ({ ...prev, [k]: v }));

  return (
    <main className="setup">
      <div className="setup-hero">
        <h1>Hold'em Trainer</h1>
        <p className="muted">Learn Texas Hold'em by playing against computer opponents, with a coach that explains every decision. Play chips only.</p>
      </div>

      <form
        className="panel setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          onStart(s);
        }}
      >
        <fieldset>
          <legend>Opponents</legend>
          <div className="segmented">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={s.opponents === n ? 'on' : undefined}>
                <input type="radio" name="opponents" checked={s.opponents === n} onChange={() => set('opponents', n)} />
                {n}
              </label>
            ))}
          </div>
          <div className="muted small">{s.opponents === 1 ? 'Heads-up: just you and one opponent.' : `${s.opponents + 1} players at the table.`}</div>
        </fieldset>

        <fieldset>
          <legend>Starting chips</legend>
          <div className="segmented">
            {[500, 1000, 2000].map((n) => (
              <label key={n} className={s.startingChips === n ? 'on' : undefined}>
                <input type="radio" name="chips" checked={s.startingChips === n} onChange={() => set('startingChips', n)} />
                {n}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Blinds</legend>
          <div className="segmented">
            {BLINDS.map(([sb, bb]) => (
              <label key={bb} className={s.bigBlind === bb ? 'on' : undefined}>
                <input
                  type="radio"
                  name="blinds"
                  checked={s.bigBlind === bb}
                  onChange={() => setS((prev) => ({ ...prev, smallBlind: sb, bigBlind: bb }))}
                />
                {sb}/{bb}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Coaching</legend>
          <label className="check">
            <input type="checkbox" checked={s.showHints} onChange={(e) => set('showHints', e.target.checked)} />
            Show hints while I play (odds, outs and a suggested move)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.reviewDecisions} onChange={(e) => set('reviewDecisions', e.target.checked)} />
            Review my decisions after each hand
          </label>
          <label className="check">
            <input type="checkbox" checked={s.showOpponentCards} onChange={(e) => set('showOpponentCards', e.target.checked)} />
            Practice mode: show opponents' cards
          </label>
        </fieldset>

        <div className="row-gap">
          <button type="submit" className="btn btn-primary">
            Start game
          </button>
          <button type="button" className="btn btn-outline" onClick={onLearn}>
            Learn the rules first
          </button>
        </div>
      </form>
    </main>
  );
}
