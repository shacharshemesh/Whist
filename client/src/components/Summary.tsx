import type { Send } from '@/lib/client';
import type { GameView } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';

interface Props {
  game: GameView;
  names: string[];
  isHost: boolean;
  busy: boolean;
  send: Send;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Results after each hand, and the final standings. */
export function Summary({ game, names, isHost, busy, send }: Props) {
  const { t } = useLanguage();
  const last = game.history.at(-1)!;
  const done = game.phase === 'gameOver';
  const best = Math.max(...game.scores);
  const order = names.map((_, seat) => seat).sort((a, b) => game.scores[b] - game.scores[a]);

  return (
    <div className="m-auto w-full max-w-lg space-y-5 py-4">
      <h2 className="text-2xl font-bold">{done ? t.gameDone : t.handDone(game.handNumber)}</h2>
      <table className="w-full tabular-nums">
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            <th className="py-2 text-start font-medium">{t.player}</th>
            <th className="px-2 text-end font-medium">{t.contract}</th>
            <th className="px-2 text-end font-medium">{t.won}</th>
            <th className="px-2 text-end font-medium">{t.points}</th>
            <th className="text-end font-medium">{t.total}</th>
          </tr>
        </thead>
        <tbody>
          {order.map((seat) => (
            <tr key={seat} className="border-b border-line/50">
              <td className="max-w-32 truncate py-3 font-medium">
                <bdi>{names[seat]}</bdi>
                {done && game.scores[seat] === best && (
                  <span className="block text-sm font-normal text-gold">{t.winner}</span>
                )}
              </td>
              <td className="px-2 text-end">{last.contracts[seat]}</td>
              <td className="px-2 text-end">{last.tricks[seat]}</td>
              <td className="px-2 text-end">
                <bdi dir="ltr" className={last.points[seat] > 0 ? 'text-gold' : ''}>
                  {signed(last.points[seat])}
                </bdi>
              </td>
              <td className="text-end text-lg font-bold">
                <bdi dir="ltr">{game.scores[seat]}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(!done || !isHost) && <p className="text-muted">{done ? t.waitingForHost : t.nextSoon}</p>}
      {isHost && (
          <button
            className="btn btn-primary w-full"
            disabled={busy}
            onClick={() => void send(done ? 'room:lobby' : 'game:next', null)}
          >
            {done ? t.playAgain : t.nextHand}
          </button>
      )}
    </div>
  );
}
