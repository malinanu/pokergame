import type { GameState } from '../engine/game';

export function HandLog({ game }: { game: GameState }) {
  const entries = game.log.filter((e) => e.hand === game.handNumber);
  return (
    <details className="panel hand-log">
      <summary>Hand history</summary>
      <ol>
        {entries.map((e, i) => (
          <li key={i} className={e.street === 'result' ? 'log-result' : undefined}>
            {e.text}
          </li>
        ))}
      </ol>
    </details>
  );
}
