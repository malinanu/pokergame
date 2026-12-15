import { renderToString } from 'react-dom/server';
import { test, expect } from 'vitest';
import { seededRng } from '../engine/cards';
import { createGame, startHand, applyAction, legalActions } from '../engine/game';
import { decideBotAction } from '../engine/bots';
import { getAdvice, reviewDecision } from '../engine/coach';
import { Table } from './Table';
import { CoachPanel } from './CoachPanel';
import { ResultPanel } from './ResultPanel';
import { ActionBar } from './ActionBar';
import { LearnPage } from './LearnPage';
import { Setup } from './Setup';
import { DEFAULT_SETTINGS } from './useGame';

test('screens render through many hands', () => {
  const rng = seededRng(7);
  let g = createGame([{ id: 'you', name: 'You', isHuman: true }, { id: 'a', name: 'Nora', isHuman: false, style: 'careful' }, { id: 'b', name: 'Vik', isHuman: false, style: 'aggressive' }], 1000, { smallBlind: 10, bigBlind: 20 });
  let shown = 0;
  for (let h = 0; h < 40 && g.phase !== 'gameOver'; h++) {
    g = startHand(g, rng);
    const reviews = [];
    while (g.phase === 'betting') {
      const human = g.players[0];
      if (g.toAct === 0) {
        const adv = getAdvice(g, 0, rng, 100);
        const legal = legalActions(g);
        expect(renderToString(<CoachPanel game={g} human={human} advice={adv} showHints onToggleHints={() => {}} />)).toContain('Coach suggests');
        renderToString(<ActionBar game={g} legal={legal} onAct={() => {}} suggestedRaise={adv.amount} />);
        const a = adv.move === 'fold' ? { type: 'fold' as const } : adv.move === 'check' ? { type: 'check' as const } : adv.move === 'call' ? { type: 'call' as const } : { type: 'raise' as const, to: adv.amount! };
        reviews.push(reviewDecision(g.handNumber, adv, a, legal));
        g = applyAction(g, a);
      } else {
        renderToString(<CoachPanel game={g} human={g.players[0]} advice={null} showHints onToggleHints={() => {}} />);
        g = applyAction(g, decideBotAction(g, rng, 60));
      }
      renderToString(<Table game={g} humanIndex={0} showOpponentCards={false} />);
    }
    const html = renderToString(<ResultPanel game={g} reviews={reviews} onNext={() => {}} />);
    expect(html).toContain('result');
    if (g.result?.showdown) shown++;
  }
  expect(shown).toBeGreaterThan(0);
  renderToString(<LearnPage onBack={() => {}} />);
  renderToString(<Setup initial={DEFAULT_SETTINGS} onStart={() => {}} onLearn={() => {}} />);
});
