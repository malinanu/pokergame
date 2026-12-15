import { useState } from 'react';
import { legalActions } from './engine/game';
import { ActionBar } from './ui/ActionBar';
import { CoachPanel } from './ui/CoachPanel';
import { HandLog } from './ui/HandLog';
import { LearnPage } from './ui/LearnPage';
import { ResultPanel } from './ui/ResultPanel';
import { Setup } from './ui/Setup';
import { Table } from './ui/Table';
import { useGame } from './ui/useGame';

type View = 'setup' | 'learn' | 'play';

export function App() {
  const g = useGame();
  const [view, setView] = useState<View>('setup');
  const [returnTo, setReturnTo] = useState<View>('setup');

  const openLearn = () => {
    setReturnTo(view);
    setView('learn');
  };

  if (view === 'learn') return <LearnPage onBack={() => setView(returnTo)} />;

  if (view === 'setup' || !g.game || !g.human) {
    return (
      <Setup
        initial={g.settings}
        onLearn={openLearn}
        onStart={(s) => {
          g.newGame(s);
          setView('play');
        }}
      />
    );
  }

  const { game, human } = g;
  const handOver = game.phase !== 'betting';
  const legal = g.humanToAct ? legalActions(game) : null;
  const waitingOn = game.toAct !== null && !handOver ? game.players[game.toAct] : null;

  return (
    <div className="play">
      <header className="topbar">
        <div className="brand">Hold'em Trainer</div>
        <div className="muted small">
          Hand {game.handNumber} · Blinds {game.config.smallBlind}/{game.config.bigBlind} · Play chips only
        </div>
        <nav className="row-gap">
          <button className="btn btn-ghost" onClick={openLearn}>
            Rules
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              g.quit();
              setView('setup');
            }}
          >
            New game
          </button>
        </nav>
      </header>

      <div className="play-grid">
        <section className="play-main">
          <Table game={game} humanIndex={g.humanIndex} showOpponentCards={g.settings.showOpponentCards} />
          <div className="action-area" aria-live="polite">
            {legal && <ActionBar game={game} legal={legal} onAct={g.act} suggestedRaise={g.settings.showHints ? g.advice?.amount : undefined} />}
            {!legal && !handOver && waitingOn && (
              <div className="waiting muted">{human.folded ? `You folded. ${waitingOn.name} is thinking…` : `${waitingOn.name} is thinking…`}</div>
            )}
          </div>
          <HandLog game={game} />
        </section>
        {handOver ? (
          <ResultPanel game={game} reviews={g.reviews} onNext={g.nextHand} />
        ) : (
          <CoachPanel
            game={game}
            human={human}
            advice={g.advice}
            showHints={g.settings.showHints}
            onToggleHints={() => g.setSettings((s) => ({ ...s, showHints: !s.showHints }))}
          />
        )}
      </div>
    </div>
  );
}
