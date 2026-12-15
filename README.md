# Hold'em Trainer

A browser game for learning **No-Limit Texas Hold'em** by playing against computer opponents, with a coach that explains what is happening and why.

Play chips only. There is no real money, no accounts and no network calls: everything runs in your browser.

## What it teaches

- **Rules as you play.** A Rules screen walks through a hand (blinds, hole cards, flop, turn, river, showdown), every action, and the hand rankings with example cards.
- **Your best hand right now.** The coach panel names your current five-card hand ("Two pair, Kings and Sevens") and your starting-hand strength before the flop.
- **Odds while you decide.** Chance to win (Monte Carlo against the hands opponents would plausibly bet with), pot odds, outs with the exact cards listed, and the "rule of 2 and 4" estimate.
- **A suggested move with reasons.** Fold, check, call, bet or raise, with a bet size the action bar pre-fills.
- **Why the hand was won.** After each hand, a plain explanation of who won and why, including kickers, split pots and side pots.
- **A review of your decisions.** Each choice you made is compared with the coach's suggestion and marked Good, Close call or Costly, followed by one lesson from the hand.

Hints, decision reviews and a practice mode that shows opponents' cards can each be switched on or off when you start a game.

Opponents have different styles so you can learn to read them: Nora and Omar play carefully, Vik is aggressive, Leo plays too many hands, and Priya is balanced.

## Run it

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

Other scripts:

```bash
npm test          # run the test suite once
npm run test:watch
npm run typecheck
npm run build     # production build into dist/
npm run preview   # serve the production build locally
```

### Replaying the same cards

Add `?seed=` to the URL, for example http://localhost:5173/?seed=42, to get the same shuffles every time. Handy for replaying a hand you want to study, or for reproducing a bug. Without a seed, cards are shuffled with `crypto.getRandomValues`.

## How it's built

React 19 + TypeScript + Vite, tested with Vitest. Client-only by design: a learning game has no need for a server, and keeping the poker logic as pure TypeScript makes it easy to test and to reuse later (for example in a Next.js or React Native front end).

```
src/
  engine/            Pure game logic, no React
    cards.ts         Cards, deck, seeded and secure shuffles
    evaluator.ts     Best-of-7 hand evaluator, hand names, "why X beats Y" text
    game.ts          Table state machine: blinds, betting rounds, min-raise rules,
                     all-ins, side pots, showdown, split pots, button movement
    equity.ts        Monte Carlo win-chance estimate
    preflop.ts       Starting-hand strength (Chen formula) and tiers
    ranges.ts        Which hands an opponent would plausibly bet with
    coach.ts         Advice, outs, decision reviews, result explanations
    bots.ts          Computer opponents with different styles
  ui/                React components and the useGame hook
```

Every engine function takes a game state and returns a new one, so the UI never mutates state and tests can replay hands exactly.

### Tests

- `evaluator.test.ts`: every hand category, wheel straights, kickers, ties, best-five selection from seven cards, descriptions.
- `game.test.ts`: blinds and heads-up order, button movement, betting options, minimum raises, short all-ins not reopening the betting, side pots, uncalled bets, odd-chip split pots, and long random sessions that check no chips are created or lost.
- `coach.test.ts`: starting-hand scores, outs, equity sanity checks, pot odds, advice, decision reviews and explanations.
- `ui/screens.test.tsx`: renders every screen through dozens of simulated hands.

## Limits worth knowing

- The coach is a teaching aid, not a solver. Its win chance assumes opponents bet with a pair or better or a strong draw; real players vary.
- Computer opponents follow simple, readable strategies so their play can be learned from. They do not adapt to you.
- No-limit cash-game style only: blinds do not rise, and there are no tournaments yet.
