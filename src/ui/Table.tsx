import { type Card, sameCard } from '../engine/cards';
import { STYLE_LABELS } from '../engine/bots';
import { type GameState, potTotal } from '../engine/game';
import { EmptyCardSlot, PlayingCard } from './PlayingCard';

interface Props {
  game: GameState;
  humanIndex: number;
  showOpponentCards: boolean;
}

const BOARD_LABELS = ['Flop', 'Flop', 'Flop', 'Turn', 'River'];

/** Places seats on an ellipse, starting with the human at the bottom and going clockwise. */
function seatPosition(offset: number, count: number): { left: string; top: string } {
  const angle = Math.PI / 2 + (offset * 2 * Math.PI) / count;
  const left = 50 + 43 * Math.cos(angle);
  const top = 50 + 39 * Math.sin(angle);
  return { left: `${left}%`, top: `${top}%` };
}

export function Table({ game, humanIndex, showOpponentCards }: Props) {
  const n = game.players.length;
  const result = game.result;
  const handOver = game.phase !== 'betting';
  const winners = new Set(result ? result.pots.flatMap((p) => p.winners) : []);
  // Cards that make up a winning hand get a gold outline at showdown.
  const winningCards: Card[] = result?.showdown ? result.pots.filter((p) => !p.uncontested).flatMap((p) => p.winners.flatMap((id) => result.hands[id]?.cards ?? [])) : [];
  const isWinning = (c: Card) => winningCards.some((w) => sameCard(w, c));

  return (
    <div className="table" aria-label="Poker table">
      <div className="table-center">
        <div className="pot">
          Pot <strong>{potTotal(game)}</strong>
        </div>
        <div className="board" aria-label="Community cards">
          {BOARD_LABELS.map((label, i) =>
            game.board[i] ? (
              <PlayingCard key={i} card={game.board[i]} size="lg" highlight={isWinning(game.board[i])} />
            ) : (
              <EmptyCardSlot key={i} label={label} size="lg" />
            ),
          )}
        </div>
      </div>

      {game.players.map((p, i) => {
        const offset = (i - humanIndex + n) % n;
        const isHuman = i === humanIndex;
        const toAct = game.toAct === i;
        const reveal = isHuman || showOpponentCards || (handOver && !!result?.showdown && !p.folded && p.inHand);
        const roles = [i === game.dealer ? 'D' : null, i === game.sbIndex ? 'SB' : null, i === game.bbIndex ? 'BB' : null].filter(Boolean);
        return (
          <div
            key={p.id}
            className={`seat${isHuman ? ' seat-human' : ''}${p.folded || !p.inHand ? ' seat-out' : ''}`}
            style={seatPosition(offset, n)}
          >
            <div className="seat-cards">
              {p.hole.map((c, k) => (
                <PlayingCard key={k} card={c} faceDown={!reveal} size={isHuman ? 'lg' : 'sm'} highlight={handOver && isWinning(c)} />
              ))}
            </div>
            <div className={`seat-box${toAct ? ' seat-active' : ''}${handOver && winners.has(p.id) ? ' seat-winner' : ''}`}>
              <div className="seat-name">
                {p.name}
                {!p.isHuman && p.style ? <span className="seat-style"> · {STYLE_LABELS[p.style]}</span> : null}
              </div>
              <div className="seat-chips">{p.inHand || p.chips > 0 ? `${p.chips.toLocaleString()} chips` : 'Out of chips'}</div>
            </div>
            <div className="seat-tags">
              {p.bet > 0 && <span className="tag tag-bet">{p.allIn ? `All-in ${p.bet}` : `Bet ${p.bet}`}</span>}
              {p.bet === 0 && p.lastAction && <span className="tag">{p.lastAction}</span>}
              {toAct && !isHuman && <span className="tag">Thinking…</span>}
              {roles.map((r) => (
                <span key={r} className={`tag ${r === 'D' ? 'tag-dealer' : ''}`} title={r === 'D' ? 'Dealer button' : r === 'SB' ? 'Small blind' : 'Big blind'}>
                  {r}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
