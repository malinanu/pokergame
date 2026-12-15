import { SUIT_SYMBOLS, rankLabel } from '../engine/cards';
import type { Advice } from '../engine/coach';
import { describeHand, evaluateHand } from '../engine/evaluator';
import type { GameState, Player } from '../engine/game';
import { describeStartingHand, startingTier } from '../engine/preflop';

interface Props {
  game: GameState;
  human: Player;
  advice: Advice | null;
  showHints: boolean;
  onToggleHints: () => void;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function CoachPanel({ game, human, advice, showHints, onToggleHints }: Props) {
  const inHand = human.inHand && !human.folded;
  const made = inHand && game.board.length >= 3 ? describeHand(evaluateHand([...human.hole, ...game.board])) : null;
  const starting = human.hole.length === 2 ? describeStartingHand(human.hole) : null;

  return (
    <aside className="panel coach" aria-label="Coach">
      <div className="panel-head">
        <h2>Coach</h2>
        <label className="toggle">
          <input type="checkbox" checked={showHints} onChange={onToggleHints} />
          Hints
        </label>
      </div>

      {!inHand && <p className="muted">You're out of this hand. Watch how the others play it.</p>}

      {inHand && (
        <div>
          <div className="eyebrow">{made ? 'Your best hand now' : 'Your starting hand'}</div>
          <div className="big">{advice?.madeHand ?? made ?? starting}</div>
          {starting && (
            <div className="muted small">
              {made ? `Started with ${starting}` : starting} · {startingTier(human.hole)}
            </div>
          )}
          {advice?.boardPlays && <div className="note small">This hand comes from the shared cards, so everyone has it.</div>}
        </div>
      )}

      {inHand && showHints && advice && (
        <>
          <div>
            <div className="row-between">
              <span>Chance to win</span>
              <strong>{pct(advice.equity)}</strong>
            </div>
            <div className="meter" role="img" aria-label={`Chance to win ${pct(advice.equity)}${advice.potOdds !== null ? `, need ${pct(advice.potOdds)}` : ''}`}>
              <div className="meter-fill" style={{ width: pct(advice.equity) }} />
              {advice.potOdds !== null && <div className="meter-mark" style={{ left: pct(advice.potOdds) }} />}
            </div>
            <div className="muted small">
              Against {advice.opponents} opponent{advice.opponents === 1 ? '' : 's'}
              {advice.facingBet ? `, counting only hands that would bet like this (${pct(advice.equityVsRandom)} against any cards)` : ''}.
              {advice.potOdds !== null ? ` White mark: the ${pct(advice.potOdds)} you need to call.` : ''}
            </div>
          </div>

          <div className="stat-grid">
            <div className="stat">
              <div className="muted small">Pot odds</div>
              <div className="stat-value">{advice.potOdds === null ? 'Free' : pct(advice.potOdds)}</div>
              <div className="muted small">{advice.toCall > 0 ? `Risk ${advice.toCall} to win ${advice.pot}` : 'Nothing to call'}</div>
            </div>
            <div className="stat">
              <div className="muted small">Outs</div>
              <div className="stat-value">{advice.outs ? `${advice.outs.count} cards` : '—'}</div>
              <div className="muted small">
                {advice.outs && advice.outs.count > 0
                  ? `${pct(advice.outs.chance)} to improve (rule of ${advice.outs.cardsToCome === 2 ? 4 : 2}: ${pct(advice.outs.ruleOfThumb)})`
                  : advice.street === 'preflop'
                    ? 'Counted after the flop'
                    : advice.street === 'river'
                      ? 'No cards left to come'
                      : 'Nothing improves you much'}
              </div>
            </div>
          </div>

          {advice.outs && advice.outs.groups.length > 0 && (
            <ul className="outs-list">
              {advice.outs.groups.map((g) => (
                <li key={g.category}>
                  <strong>{g.cards.length}</strong> make {g.name.toLowerCase()}:{' '}
                  <span className="muted">{g.cards.map((c) => `${rankLabel(c.rank)}${SUIT_SYMBOLS[c.suit]}`).join(' ')}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="suggestion">
            <div className="eyebrow eyebrow-accent">Coach suggests</div>
            <div className="suggestion-move">{advice.headline}</div>
            {advice.reasons.map((r, i) => (
              <p key={i}>{r}</p>
            ))}
          </div>
        </>
      )}

      {inHand && showHints && !advice && <p className="muted">The coach will help when it's your turn.</p>}
      {inHand && !showHints && <p className="muted">Hints are off. Turn them on any time for odds and a suggested move.</p>}

      <details className="glossary">
        <summary>What do these words mean?</summary>
        <dl>
          <dt>Outs</dt>
          <dd>Cards still in the deck that would improve your hand.</dd>
          <dt>Pot odds</dt>
          <dd>What you must pay compared with the pot you could win. If your chance to win is higher, calling makes money over time.</dd>
          <dt>Kicker</dt>
          <dd>The highest card outside your pair or set. It breaks ties between equal hands.</dd>
          <dt>Position</dt>
          <dd>Acting later in a betting round is an advantage, because you see what others did first.</dd>
        </dl>
      </details>
    </aside>
  );
}
