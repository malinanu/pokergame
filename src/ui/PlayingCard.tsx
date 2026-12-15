import { type Card, SUIT_SYMBOLS, cardName, rankLabel } from '../engine/cards';

interface Props {
  card?: Card;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  highlight?: boolean;
  dim?: boolean;
}

export function PlayingCard({ card, faceDown, size = 'md', highlight, dim }: Props) {
  const cls = ['card', `card-${size}`, highlight ? 'card-win' : '', dim ? 'card-dim' : ''].join(' ');
  if (faceDown || !card) {
    return <div className={`${cls} card-back`} role="img" aria-label="Face-down card" />;
  }
  const red = card.suit === 'h' || card.suit === 'd';
  return (
    <div className={`${cls} ${red ? 'card-red' : 'card-black'}`} role="img" aria-label={cardName(card)}>
      <span aria-hidden="true">{rankLabel(card.rank)}</span>
      <span aria-hidden="true" className="card-suit">
        {SUIT_SYMBOLS[card.suit]}
      </span>
    </div>
  );
}

export function EmptyCardSlot({ label, size = 'md' }: { label: string; size?: 'sm' | 'md' | 'lg' }) {
  return <div className={`card card-${size} card-slot`}>{label}</div>;
}
