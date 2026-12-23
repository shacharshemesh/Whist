import { useState, type CSSProperties } from 'react';
import type { Send } from '@/lib/client';
import { TRICKS } from '@whist/shared/game/cards';
import type { Card, GameView } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';
import { useTurnAlert } from '@/lib/turnAlert';
import type { RoomView, SeatView } from '@whist/shared/protocol';
import { ContractPanel, TrumpPanel } from './BidPanels';
import { PlayingCard, SuitChip } from './Card';
import { ScoresButton } from './Scores';
import { Summary } from './Summary';

interface Props {
  room: RoomView;
  game: GameView;
  busy: boolean;
  send: Send;
  onLeave: () => void;
}

type Side = 'bottom' | 'left' | 'top' | 'right';

/** Screen positions in clockwise play order, starting with the viewer. The same in both languages. */
const SIDES: Record<3 | 4, Side[]> = { 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'] };
const SEAT_AREA: Record<Side, string> = {
  bottom: '',
  left: 'col-start-1 row-start-2 place-self-center',
  top: 'col-span-3 row-start-1 justify-self-center',
  right: 'col-start-3 row-start-2 place-self-center',
};
const TRICK_AREA: Record<Side, string> = {
  bottom: 'col-start-2 row-start-3',
  left: 'col-start-1 row-start-2',
  top: 'col-start-2 row-start-1',
  right: 'col-start-3 row-start-2',
};
/** Roughly where each player sits, seen from the middle of the trick: played cards come from there. */
const OFFSET: Record<Side, [x: string, y: string]> = {
  bottom: ['0rem', '10rem'],
  left: ['-8rem', '0rem'],
  top: ['0rem', '-7rem'],
  right: ['8rem', '0rem'],
};

export function Table({ room, game, busy, send, onLeave }: Props) {
  const { t } = useLanguage();
  const { seat: me, legal } = game;
  useTurnAlert(legal !== null, t.yourTurn);
  const names = room.seats.map((seat, i) => seat.nickname ?? `${t.bot} ${i + 1}`);
  const sideOf = (seat: number) =>
    SIDES[game.playerCount][(seat - me + game.playerCount) % game.playerCount];
  const others = room.seats.map((_, i) => i).filter((i) => i !== me);

  const contractTotal = game.contracts.reduce<number>((sum, c) => sum + (c ?? 0), 0);
  const allBid = game.contracts.every((c) => c !== null);
  const finished = game.phase === 'handOver' || game.phase === 'gameOver';
  const playable = legal?.kind === 'play' && !busy ? legal.cards : [];
  // The card just tapped lifts while the move is on its way. The new state then moves it to the trick.
  const [picked, setPicked] = useState<Card | null>(null);
  // Only a fresh deal animates, not a hand that is already being played when the page loads.
  const dealing = game.phase === 'trumpBidding';

  const status = !legal ? t.turnOf(names[game.turn]) : legal.kind === 'play' ? `${t.yourTurn}: ${t.playCard}` : t.yourTurn;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-y border-line/60 py-1.5 text-sm">
        <span>
          <span className="text-muted">{t.hand}</span>{' '}
          <bdi dir="ltr">
            {game.handNumber}/{game.totalHands}
          </bdi>
        </span>
        <span>
          <span className="text-muted">{t.trump}</span>{' '}
          {game.trump ? <SuitChip suit={game.trump} /> : t.trumpOpen}
        </span>
        {game.contracts.some((c) => c !== null) && (
          <span>
            <span className="text-muted">{t.bidTotal}</span> {contractTotal}
            {allBid && <strong className="text-gold"> {contractTotal > TRICKS ? t.over : t.under}</strong>}
          </span>
        )}
        <span className="ms-auto flex">
          <ScoresButton game={game} names={names} />
          <button className="min-h-9 rounded-lg px-3 hover:bg-felt-light" onClick={onLeave}>
            {t.leave}
          </button>
        </span>
      </div>

      {finished ? (
        <Summary game={game} names={names} isHost={room.seats[me].isHost} busy={busy} send={send} />
      ) : (
        <>
          <div
            dir="ltr"
            className="grid flex-1 grid-cols-[minmax(5.5rem,1fr)_minmax(0,22rem)_minmax(5.5rem,1fr)] grid-rows-[auto_1fr] gap-x-2 gap-y-3"
          >
            {others.map((seat) => (
              <div key={seat} className={SEAT_AREA[sideOf(seat)]}>
                <SeatBadge game={game} seat={seat} name={names[seat]} info={room.seats[seat]} />
              </div>
            ))}
            {/* Bidding controls need the full width on a phone, so there they sit below the table. */}
            <div className="col-start-2 row-start-2 self-center">
              {game.phase === 'trickPlay' ? (
                <Trick game={game} names={names} sideOf={sideOf} />
              ) : (
                <LeadingBid game={game} names={names} />
              )}
            </div>
          </div>

          <div className="mx-auto w-full max-w-sm">
            {legal?.kind === 'trump' && <TrumpPanel game={game} legal={legal} busy={busy} send={send} />}
            {legal?.kind === 'contract' && <ContractPanel game={game} legal={legal} busy={busy} send={send} />}
          </div>

          <div className="flex items-center justify-between gap-3">
            <SeatBadge game={game} seat={me} name={names[me]} info={room.seats[me]} isMe />
            <p role="status" className={`text-end font-medium ${legal ? 'text-gold' : 'text-muted'}`}>
              {status}
            </p>
          </div>
          <div dir="ltr" className="grid grid-cols-7 gap-1.5 sm:flex sm:justify-center">
            {game.hand.map((card, i) => (
              <div key={card} className="w-full sm:max-w-20" style={{ '--deal-index': i } as CSSProperties}>
                <PlayingCard
                  card={card}
                  className={`w-full ${dealing ? 'animate-deal' : ''} ${
                    busy && picked === card ? '-translate-y-4 ring-2 ring-gold' : ''
                  }`}
                  dimmed={legal?.kind === 'play' && !legal.cards.includes(card)}
                  onPlay={
                    playable.includes(card)
                      ? () => {
                          setPicked(card);
                          void send('game:action', { type: 'play', card });
                        }
                      : undefined
                  }
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface SeatProps {
  game: GameView;
  seat: number;
  name: string;
  info: SeatView;
  isMe?: boolean;
}

function SeatBadge({ game, seat, name, info, isMe }: SeatProps) {
  const { t, dir } = useLanguage();
  const active = game.turn === seat;
  const contract = game.contracts[seat];
  const call = game.calls[seat];

  return (
    <div
      dir={dir}
      className={`min-w-22 rounded-lg border-2 px-2 py-1.5 text-sm ${isMe ? '' : 'text-center'} ${
        active ? 'border-gold bg-felt-light' : 'border-transparent bg-felt-deep'
      }`}
    >
      <p className={`truncate font-medium ${isMe ? 'max-w-40' : 'max-w-18 sm:max-w-40'}`}>
        <bdi>{name}</bdi>
      </p>
      <p className="text-muted">
        {t.score} <bdi dir="ltr">{game.scores[seat]}</bdi>
      </p>
      <p className="min-h-5 whitespace-nowrap tabular-nums">
        {game.phase === 'trumpBidding'
          ? call && (call === 'pass' ? t.pass : <SuitChip suit={call.suit} count={call.count} />)
          : contract !== null &&
            (game.phase === 'trickPlay' ? (
              <>
                {t.won} <bdi dir="ltr">{`${game.tricksWon[seat]}/${contract}`}</bdi>
              </>
            ) : (
              `${t.contract} ${contract}`
            ))}
      </p>
      {info.kind === 'human' && (info.botControlled || !info.connected) && (
        <p className="text-gold">{info.botControlled ? t.botPlaying : t.away}</p>
      )}
    </div>
  );
}

function LeadingBid({ game, names }: { game: GameView; names: string[] }) {
  const { t, dir } = useLanguage();
  const bid = game.leadingBid;
  return (
    <div dir={dir} className="text-center">
      <p className="text-sm text-muted">{bid ? t.leadingBid : t.noBid}</p>
      {bid && (
        <p className="mt-1 text-xl">
          <SuitChip suit={bid.suit} count={bid.count} /> <bdi>{names[bid.seat]}</bdi>
        </p>
      )}
    </div>
  );
}

/** The current trick, or the previous one until somebody leads again. */
function Trick({ game, names, sideOf }: { game: GameView; names: string[]; sideOf: (seat: number) => Side }) {
  const { t, dir } = useLanguage();
  const previous = game.trick.length ? null : game.lastTrick;
  const cards = previous?.cards ?? game.trick;
  const [toX, toY] = previous ? OFFSET[sideOf(previous.winner)] : ['0rem', '0rem'];
  return (
    <div>
      <div className="mx-auto grid max-w-60 grid-cols-3 grid-rows-3 place-items-center">
        {cards.map(({ seat, card }) => {
          const [fromX, fromY] = OFFSET[sideOf(seat)];
          const motion = { '--from-x': fromX, '--from-y': fromY, '--to-x': toX, '--to-y': toY } as CSSProperties;
          // Each card keeps its element when the trick ends, so its flight in isn't restarted.
          // The outer element sweeps the finished trick to the winner.
          return (
            <div key={card} style={motion} className={`${TRICK_AREA[sideOf(seat)]} ${previous ? 'animate-collect' : ''}`}>
              <PlayingCard card={card} dimmed={!!previous && previous.winner !== seat} className="animate-play w-12 sm:w-16" />
            </div>
          );
        })}
      </div>
      <p dir={dir} className="mt-2 min-h-6 text-center text-sm">
        {previous && t.wonTrick(names[previous.winner])}
      </p>
    </div>
  );
}
