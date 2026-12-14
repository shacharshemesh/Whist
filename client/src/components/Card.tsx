import { rankOf, suitOf } from '@whist/shared/game/cards';
import type { Card, Suit } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';

/** The trailing selector asks for the text glyph, so phones don't swap in an emoji. */
const SYMBOLS: Record<Suit, string> = { C: '♣︎', D: '♦︎', H: '♥︎', S: '♠︎' };
const FACES: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export function SuitIcon({ suit }: { suit: Suit }) {
  const { t } = useLanguage();
  return (
    <span role="img" aria-label={t.suits[suit]}>
      {SYMBOLS[suit]}
    </span>
  );
}

/** A suit on a paper chip, so red and black stay readable on the dark table. */
export function SuitChip({ suit, count }: { suit: Suit; count?: number }) {
  const red = suit === 'D' || suit === 'H';
  return (
    <span
      dir="ltr"
      className={`inline-flex items-center gap-0.5 rounded bg-paper px-1.5 font-bold ${red ? 'text-suit-red' : 'text-ink'}`}
    >
      {count}
      <SuitIcon suit={suit} />
    </span>
  );
}

interface Props {
  card: Card;
  dimmed?: boolean;
  onPlay?: () => void;
  className?: string;
}

export function PlayingCard({ card, dimmed, onPlay, className = '' }: Props) {
  const { t } = useLanguage();
  const suit = suitOf(card);
  const rank = FACES[rankOf(card)] ?? String(rankOf(card));
  const red = suit === 'D' || suit === 'H';
  const look = `flex aspect-[5/7] flex-col items-center justify-center rounded-md border border-ink/25 bg-paper leading-none shadow-md transition-transform ${
    red ? 'text-suit-red' : 'text-ink'
  } ${dimmed ? 'brightness-[.62]' : ''} ${className}`;
  const face = (
    <>
      <span aria-hidden className="text-[1.35em] font-bold">
        {rank}
      </span>
      <span aria-hidden className="text-[1.6em]">
        {SYMBOLS[suit]}
      </span>
    </>
  );
  const label = `${rank} ${t.suits[suit]}`;

  if (!onPlay) {
    return (
      <span role="img" aria-label={label} className={look}>
        {face}
      </span>
    );
  }
  return (
    <button aria-label={label} onClick={onPlay} className={`${look} hover:-translate-y-2 focus-visible:-translate-y-2`}>
      {face}
    </button>
  );
}
