import { useRef, useState } from 'react';
import type { Send } from '@/lib/client';
import { handOptions } from '@whist/shared/game/engine';
import type { PlayerCount } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';
import type { RoomView } from '@whist/shared/protocol';
import { Choice } from './Choice';

interface Props {
  room: RoomView;
  busy: boolean;
  send: Send;
  onLeave: () => void;
}

export function Lobby({ room, busy, send, onLeave }: Props) {
  const { t } = useLanguage();
  const isHost = room.seats[room.yourSeat]?.isHost;
  const seats = Array.from({ length: room.playerCount }, (_, i) => room.seats[i]);

  return (
    <div className="m-auto grid w-full max-w-3xl gap-10 py-6 md:grid-cols-2">
      <section>
        <p className="text-sm text-muted">{t.roomCode}</p>
        <p dir="ltr" className="mb-5 text-5xl font-bold tracking-wider rtl:text-right">
          {room.code}
        </p>
        <InviteLink code={room.code} />
      </section>

      <section className="space-y-6">
        <ul className="divide-y divide-line/60 border-y border-line/60">
          {seats.map((seat, i) => (
            <li key={i} className="flex min-h-12 items-center justify-between gap-3">
              {seat ? (
                <>
                  <span className={seat.connected ? 'font-medium' : 'text-muted'}>
                    <bdi>{seat.nickname}</bdi>
                    {i === room.yourSeat && <span className="text-muted"> ({t.you})</span>}
                  </span>
                  <span className="text-sm text-gold">
                    {!seat.connected ? t.away : seat.isHost ? t.host : ''}
                  </span>
                </>
              ) : (
                <span className="text-muted">{t.emptySeat}</span>
              )}
            </li>
          ))}
        </ul>
        <Choice
          label={t.players}
          options={[3, 4]}
          value={room.playerCount}
          disabled={!isHost || busy}
          onChange={(n) => {
            const playerCount = n as PlayerCount;
            void send('room:settings', { playerCount, totalHands: playerCount });
          }}
        />
        <Choice
          label={t.hands}
          options={handOptions(room.playerCount)}
          value={room.totalHands}
          disabled={!isHost || busy}
          onChange={(totalHands) => void send('room:settings', { playerCount: room.playerCount, totalHands })}
        />
        {isHost ? (
          <button className="btn btn-primary w-full" disabled={busy} onClick={() => void send('room:start', null)}>
            {t.start}
          </button>
        ) : (
          <p className="text-center text-muted">{t.waitingForHost}</p>
        )}
        <button className="btn w-full" onClick={onLeave}>
          {t.leave}
        </button>
      </section>
    </div>
  );
}

function InviteLink({ code }: { code: string }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function copy() {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(input.current!.value);
    } catch {
      // The clipboard API is missing on plain http, such as a local network address.
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div>
      <label htmlFor="invite" className="mb-1.5 block text-sm text-muted">
        {t.inviteTitle}
      </label>
      <div className="flex gap-2">
        <input id="invite" ref={input} dir="ltr" readOnly className="field" value={`${location.origin}/room/${code}`} />
        <button className="btn shrink-0" onClick={copy} aria-live="polite">
          {copied ? t.copied : t.copyLink}
        </button>
      </div>
    </div>
  );
}
