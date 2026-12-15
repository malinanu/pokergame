import { parseCards } from '../engine/cards';
import { HAND_RANKINGS } from '../engine/evaluator';
import { PlayingCard } from './PlayingCard';

export function LearnPage({ onBack }: { onBack: () => void }) {
  return (
    <main className="learn">
      <div className="row-between">
        <h1>How Texas Hold'em works</h1>
        <button className="btn btn-outline" onClick={onBack}>
          Back
        </button>
      </div>

      <section className="panel">
        <h2>A hand in five steps</h2>
        <ol className="steps">
          <li>
            <strong>Blinds.</strong> The two players left of the dealer button put in forced bets, the small blind and the big blind, so there is
            something to win.
          </li>
          <li>
            <strong>Hole cards.</strong> Everyone gets two private cards. A round of betting follows, starting left of the big blind.
          </li>
          <li>
            <strong>The flop.</strong> Three shared cards go face up in the middle. Another round of betting, starting left of the button.
          </li>
          <li>
            <strong>The turn and the river.</strong> A fourth shared card, more betting, then a fifth, and a last round of betting.
          </li>
          <li>
            <strong>Showdown.</strong> Players still in show their cards. Each makes the best five-card hand from their two cards and the five shared
            ones. The best hand wins the pot. If everyone else folds earlier, the last player wins without showing.
          </li>
        </ol>
        <p className="muted">The button moves one seat to the left after every hand, so everyone takes turns paying the blinds and acting last.</p>
      </section>

      <section className="panel">
        <h2>Your choices on each turn</h2>
        <dl className="actions-list">
          <dt>Check</dt>
          <dd>Pass without betting. Only allowed when nobody has bet this round.</dd>
          <dt>Bet</dt>
          <dd>Put chips in when nobody has yet. Others must match it to stay in.</dd>
          <dt>Call</dt>
          <dd>Match the current bet.</dd>
          <dt>Raise</dt>
          <dd>Increase the bet. A raise must be at least as big as the last bet or raise.</dd>
          <dt>Fold</dt>
          <dd>Give up the hand and any chips you already put in.</dd>
          <dt>All-in</dt>
          <dd>Bet all your chips. If others bet more, you can only win the part you matched, and the rest becomes a side pot.</dd>
        </dl>
        <p className="muted">This is no-limit Hold'em: you may bet any amount up to all your chips.</p>
      </section>

      <section className="panel">
        <h2>Hand rankings, strongest first</h2>
        <ol className="rankings">
          {HAND_RANKINGS.map((r) => (
            <li key={r.name}>
              <div className="ranking-cards">
                {parseCards(r.example).map((c, i) => (
                  <PlayingCard key={i} card={c} size="sm" />
                ))}
              </div>
              <div>
                <strong>{r.name}</strong>
                <div className="muted small">{r.description}</div>
              </div>
            </li>
          ))}
        </ol>
        <p className="muted">Suits never rank above one another. Two equal hands split the pot.</p>
      </section>

      <section className="panel">
        <h2>Three ideas that make you better fast</h2>
        <ul className="steps">
          <li>
            <strong>Play fewer hands.</strong> Most starting hands lose money. Pairs, two high cards and suited connectors are worth playing; the rest
            usually is not.
          </li>
          <li>
            <strong>Compare your chance to win with the price.</strong> If you must put in 50 to win a pot of 150, you are paying 25% of the final pot,
            so you need to win more than a quarter of the time. The coach shows both numbers.
          </li>
          <li>
            <strong>Position matters.</strong> Acting last lets you see what everyone did first. Play more hands near the button and fewer from the
            early seats.
          </li>
        </ul>
      </section>
    </main>
  );
}
