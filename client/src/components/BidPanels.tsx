import { useState } from 'react';
import type { Send } from '@/lib/client';
import { suitsFor, TRICKS } from '@whist/shared/game/cards';
import type { GameView, Legal, Suit } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';
import { SuitChip, SuitIcon } from './Card';

interface Props<K extends Legal['kind']> {
  game: GameView;
  legal: Extract<Legal, { kind: K }>;
  busy: boolean;
  send: Send;
}

export function TrumpPanel({ game, legal, busy, send }: Props<'trump'>) {
  const { t } = useLanguage();
  const suits = suitsFor(game.playerCount);
  const [suit, setSuit] = useState<Suit>('S');
  const [wanted, setWanted] = useState(0);
  const min = legal.minBySuit[suit];
  const count = min === null ? null : Math.max(wanted, min);

  return (
    <div className="space-y-3">
      <h2 className="text-center font-medium">{t.chooseTrump}</h2>
      <div dir="ltr" className="flex gap-2">
        {suits.map((option) => (
          <button
            key={option}
            className={`min-h-12 flex-1 rounded-lg border-3 bg-paper text-2xl disabled:opacity-40 ${
              option === 'D' || option === 'H' ? 'text-suit-red' : 'text-ink'
            } ${option === suit ? 'border-gold' : 'border-transparent'}`}
            aria-pressed={option === suit}
            disabled={legal.minBySuit[option] === null}
            onClick={() => setSuit(option)}
          >
            <SuitIcon suit={option} />
          </button>
        ))}
      </div>
      <div dir="ltr" className="flex items-center justify-center gap-4">
        <button
          className="btn w-12 text-xl"
          aria-label={t.fewer}
          disabled={count === null || count === min}
          onClick={() => setWanted(count! - 1)}
        >
          −
        </button>
        <output className="w-10 text-center text-3xl font-bold tabular-nums">{count ?? '–'}</output>
        <button
          className="btn w-12 text-xl"
          aria-label={t.more}
          disabled={count === null || count === TRICKS}
          onClick={() => setWanted(count! + 1)}
        >
          +
        </button>
      </div>
      <div className="flex gap-2">
        <button className="btn flex-1" disabled={busy} onClick={() => void send('game:action', { type: 'pass' })}>
          {t.pass}
        </button>
        <button
          className="btn btn-primary flex-1"
          disabled={busy || count === null}
          onClick={() => void send('game:action', { type: 'bidTrump', count: count!, suit })}
        >
          {t.bid} {count !== null && <SuitChip suit={suit} count={count} />}
        </button>
      </div>
    </div>
  );
}

export function ContractPanel({ game, legal, busy, send }: Props<'contract'>) {
  const { t } = useLanguage();
  const wonTrump = game.leadingBid?.seat === game.seat ? game.leadingBid.count : null;
  return (
    <div className="space-y-3">
      <h2 className="text-center font-medium">{t.chooseContract}</h2>
      <div dir="ltr" className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: TRICKS + 1 }, (_, n) => (
          <button
            key={n}
            className="btn px-0 tabular-nums"
            disabled={busy || !legal.allowed.includes(n)}
            onClick={() => void send('game:action', { type: 'contract', count: n })}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-muted">
        {legal.hookForbidden !== null && t.hookNote(legal.hookForbidden)}
        {wonTrump !== null && t.minNote(wonTrump)}
      </p>
    </div>
  );
}
