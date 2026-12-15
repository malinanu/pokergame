import type { DecisionReview } from '../engine/coach';
import { explainResult } from '../engine/coach';
import type { GameState } from '../engine/game';
import { HUMAN_ID } from './useGame';

interface Props {
  game: GameState;
  reviews: DecisionReview[];
  onNext: () => void;
}

const VERDICT_LABEL = { good: 'Good', close: 'Close call', costly: 'Costly' } as const;
const STREET_LABEL = { preflop: 'Before the flop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

/** Lessons keyed to what happened, so each hand ends with one idea worth keeping. */
function lessonFor(game: GameState, reviews: DecisionReview[]): string {
  const r = game.result!;
  const costly = reviews.find((v) => v.verdict === 'costly');
  if (costly) return `Biggest leak this hand: ${costly.street === 'preflop' ? 'before the flop' : `on the ${costly.street}`} you ${costly.did.toLowerCase()}, while the coach suggested "${costly.suggested}". ${costly.note}`;
  if (!r.showdown) return 'Betting can win a pot on its own. When you bet and everyone folds, the strength of your cards never matters.';
  if (r.pots.filter((p) => !p.uncontested).length > 1) return 'When someone is all-in for less, they can only win the chips they could match. The rest forms a side pot for the others.';
  return 'At showdown, every player makes the best five-card hand from their two cards and the five shared cards. Using both, one or even none of your own cards is allowed.';
}

export function ResultPanel({ game, reviews, onNext }: Props) {
  const result = game.result;
  if (!result) return null;
  const explanation = explainResult(game, HUMAN_ID);
  const net = (id: string) => {
    const p = game.players.find((x) => x.id === id)!;
    return (result.payouts[id] ?? 0) - p.committed;
  };
  const changes = game.players.filter((p) => p.inHand).map((p) => ({ p, delta: net(p.id) })).filter((x) => x.delta !== 0);
  const human = game.players.find((p) => p.id === HUMAN_ID)!;
  const gameOver = game.phase === 'gameOver';

  return (
    <aside className="panel result" aria-label="Hand result">
      <div className="eyebrow">Hand {game.handNumber} result</div>
      <h2 className="result-headline">{explanation.headline}</h2>

      {explanation.lines.length > 0 && (
        <div>
          <div className="eyebrow eyebrow-accent">Why</div>
          {explanation.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      )}

      <ul className="chip-changes">
        {changes.map(({ p, delta }) => (
          <li key={p.id}>
            <span>{p.id === HUMAN_ID ? 'You' : p.name}</span>
            <strong className={delta > 0 ? 'pos' : 'neg'}>{delta > 0 ? `+${delta}` : delta}</strong>
          </li>
        ))}
      </ul>

      {reviews.length > 0 && (
        <div>
          <div className="eyebrow">Your decisions</div>
          <ul className="reviews">
            {reviews.map((v, i) => (
              <li key={i} className={`review review-${v.verdict}`}>
                <div className="row-between">
                  <span>
                    {STREET_LABEL[v.street]}: <strong>{v.did}</strong>
                  </span>
                  <span className={`verdict verdict-${v.verdict}`}>{VERDICT_LABEL[v.verdict]}</span>
                </div>
                <div className="muted small">Coach: {v.suggested}. {v.note}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="lesson">
        <div className="eyebrow eyebrow-accent">Lesson</div>
        <p>{lessonFor(game, reviews)}</p>
      </div>

      {!gameOver && (
        <button className="btn btn-primary btn-block" onClick={onNext} autoFocus>
          Deal next hand
        </button>
      )}
      {gameOver && (
        <p className="muted">{human.chips > 0 ? 'You won every chip at the table.' : 'You are out of chips. Start a new game from the menu.'}</p>
      )}
    </aside>
  );
}
