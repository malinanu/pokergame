import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Rng, defaultRng, seededRng } from '../engine/cards';
import { decideBotAction } from '../engine/bots';
import { type Advice, type DecisionReview, getAdvice, reviewDecision } from '../engine/coach';
import { type Action, type BotStyle, type GameState, applyAction, createGame, legalActions, startHand } from '../engine/game';

export interface Settings {
  opponents: number;
  startingChips: number;
  smallBlind: number;
  bigBlind: number;
  showHints: boolean;
  reviewDecisions: boolean;
  showOpponentCards: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  opponents: 3,
  startingChips: 1000,
  smallBlind: 10,
  bigBlind: 20,
  showHints: true,
  reviewDecisions: true,
  showOpponentCards: false,
};

const OPPONENTS: { name: string; style: BotStyle }[] = [
  { name: 'Nora', style: 'careful' },
  { name: 'Vik', style: 'aggressive' },
  { name: 'Leo', style: 'loose' },
  { name: 'Priya', style: 'balanced' },
  { name: 'Omar', style: 'careful' },
];

export const HUMAN_ID = 'you';

/** Reads an optional ?seed=123 from the URL so a session can be replayed exactly. */
function makeRng(offset: number): Rng {
  const seed = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isFinite(seed) && seed > 0 ? seededRng(seed + offset) : defaultRng();
}

const BOT_DELAY_MS = 750;

export function useGame() {
  const rngRef = useRef<Rng>(makeRng(0));
  // The coach gets its own random numbers so turning hints on or off never changes the cards dealt.
  const coachRngRef = useRef<Rng>(makeRng(1));
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [game, setGame] = useState<GameState | null>(null);
  const [reviews, setReviews] = useState<DecisionReview[]>([]);

  const humanIndex = game ? game.players.findIndex((p) => p.id === HUMAN_ID) : -1;
  const human = game && humanIndex >= 0 ? game.players[humanIndex] : null;
  const humanToAct = !!game && game.phase === 'betting' && game.toAct === humanIndex;

  const newGame = useCallback((next: Settings) => {
    setSettings(next);
    const seats = [
      { id: HUMAN_ID, name: 'You', isHuman: true },
      ...OPPONENTS.slice(0, next.opponents).map((o, i) => ({ id: `bot${i}`, name: o.name, isHuman: false, style: o.style })),
    ];
    const g = createGame(seats, next.startingChips, { smallBlind: next.smallBlind, bigBlind: next.bigBlind });
    setReviews([]);
    setGame(startHand(g, rngRef.current));
  }, []);

  const nextHand = useCallback(() => {
    setReviews([]);
    setGame((g) => (g && g.phase === 'handOver' ? startHand(g, rngRef.current) : g));
  }, []);

  const quit = useCallback(() => {
    setGame(null);
    setReviews([]);
  }, []);

  // Advice is worked out for every human decision, so the review can compare even when hints are hidden.
  const advice: Advice | null = useMemo(() => {
    if (!game || !humanToAct || (!settings.showHints && !settings.reviewDecisions)) return null;
    return getAdvice(game, humanIndex, coachRngRef.current);
  }, [game, humanToAct, humanIndex, settings.showHints, settings.reviewDecisions]);

  const act = useCallback(
    (action: Action) => {
      if (!game || !humanToAct) return;
      const legal = legalActions(game);
      if (advice && settings.reviewDecisions) {
        setReviews((r) => [...r, reviewDecision(game.handNumber, advice, action, legal)]);
      }
      setGame(applyAction(game, action));
    },
    [game, humanToAct, advice, settings.reviewDecisions],
  );

  // Computer players act after a short pause so the human can follow the action.
  useEffect(() => {
    if (!game || game.phase !== 'betting' || game.toAct === null || game.toAct === humanIndex) return;
    const humanStillIn = human && human.inHand && !human.folded;
    const timer = window.setTimeout(
      () => {
        setGame((g) => (g && g.phase === 'betting' && g.toAct !== null && g.toAct !== humanIndex ? applyAction(g, decideBotAction(g, rngRef.current)) : g));
      },
      humanStillIn ? BOT_DELAY_MS : BOT_DELAY_MS / 2,
    );
    return () => window.clearTimeout(timer);
  }, [game, humanIndex, human]);

  return { settings, setSettings, game, human, humanIndex, humanToAct, advice, reviews, newGame, nextHand, quit, act };
}
