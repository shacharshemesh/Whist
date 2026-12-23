import { useRef } from 'react';
import type { GameView } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';
import { PlayingCard, SuitChip } from './Card';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** A button in the game bar that opens every finished hand's results and the last trick. */
export function ScoresButton({ game, names }: { game: GameView; names: string[] }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const seats = names.map((_, seat) => seat);

  return (
    <>
      <button className="min-h-9 rounded-lg px-3 hover:bg-felt-light" onClick={() => dialog.current?.showModal()}>
        {t.scores}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="scores-title"
        className="m-auto max-h-[90dvh] w-[min(36rem,calc(100%-1.5rem))] rounded-xl border border-line bg-felt p-5 text-paper backdrop:bg-black/60"
        // A click on the backdrop lands on the dialog itself and closes it.
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
      >
        <h2 id="scores-title" className="mb-3 text-xl font-bold">
          {t.scores}
        </h2>

        {game.history.length ? (
          <div className="overflow-x-auto">
            <table className="w-full tabular-nums">
              <thead>
                <tr className="border-b border-line text-sm text-muted">
                  <th className="py-2 text-start font-medium">{t.hand}</th>
                  {seats.map((seat) => (
                    <th key={seat} className="max-w-24 truncate px-2 text-end font-medium">
                      <bdi>{names[seat]}</bdi>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {game.history.map((hand, i) => (
                  <tr key={i} className="border-b border-line/50">
                    <td className="py-2 whitespace-nowrap">
                      <bdi dir="ltr">{i + 1}</bdi> <SuitChip suit={hand.trump} />
                    </td>
                    {seats.map((seat) => (
                      <td key={seat} className="px-2 text-end">
                        <bdi dir="ltr" className={hand.points[seat] > 0 ? 'text-gold' : ''}>
                          {signed(hand.points[seat])}
                        </bdi>
                        <span className="block text-xs text-muted">
                          <bdi dir="ltr">{`${hand.tricks[seat]}/${hand.contracts[seat]}`}</bdi>
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th className="py-2 text-start font-medium">{t.total}</th>
                  {seats.map((seat) => (
                    <td key={seat} className="px-2 text-end text-lg font-bold">
                      <bdi dir="ltr">{game.scores[seat]}</bdi>
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
            <p className="mt-1 text-xs text-muted">{t.scoresKey}</p>
          </div>
        ) : (
          <p className="text-muted">{t.noScoresYet}</p>
        )}

        {game.lastTrick && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm text-muted">
              {t.lastTrick}: {t.wonTrick(names[game.lastTrick.winner])}
            </h3>
            <div dir="ltr" className="flex gap-2">
              {game.lastTrick.cards.map(({ seat, card }) => (
                <figure key={card} className="w-14 text-center text-xs">
                  <PlayingCard card={card} dimmed={seat !== game.lastTrick!.winner} className="w-full" />
                  <figcaption className="mt-1 truncate">
                    <bdi>{names[seat]}</bdi>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        <form method="dialog" className="mt-5">
          <button className="btn w-full">{t.close}</button>
        </form>
      </dialog>
    </>
  );
}
