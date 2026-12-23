import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { PlayingCard } from '@/components/Card';
import { Choice } from '@/components/Choice';
import { NicknameField } from '@/components/NicknameField';
import type { PlayerCount } from '@whist/shared/game/types';
import { useLanguage } from '@/i18n';
import { refreshAuth, useAuth } from '@/lib/auth';
import { nicknameStore, request, type RequestError } from '@/lib/client';

export function HomePage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const saved = nicknameStore.use();
  const user = useAuth()?.user;
  const [typed, setTyped] = useState<string | null>(null);
  // Back from a game: the total may have changed.
  useEffect(() => refreshAuth(), []);
  // A signed-in player plays under their account's name.
  const nickname = user?.name ?? typed ?? saved;
  const [players, setPlayers] = useState<PlayerCount>(4);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = nickname.trim();
    if (!name) return setError('invalid');
    const joining = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'join';
    if (!user) nicknameStore.set(name);
    setError(null);
    setBusy(true);
    const result = joining
      ? await request('room:join', { nickname: name, code })
      : await request('room:create', { nickname: name, playerCount: players });
    if (result.ok) return void navigate(`/room/${result.data.code}`);
    setError(result.error);
    setBusy(false);
  }

  return (
    <div className="grid flex-1 content-center gap-10 py-6 md:grid-cols-2 md:items-center">
      <div>
        <div dir="ltr" aria-hidden className="mb-8 flex text-xl sm:text-2xl">
          <PlayingCard card="S14" className="w-20 -rotate-6 sm:w-24" />
          <PlayingCard card="H13" className="-ml-5 w-20 -rotate-2 sm:w-24" />
          <PlayingCard card="C12" className="-ml-5 w-20 rotate-2 sm:w-24" />
          <PlayingCard card="D11" className="-ml-5 w-20 rotate-6 sm:w-24" />
        </div>
        <h1 className="max-w-[16ch] text-3xl font-bold text-balance sm:text-4xl">{t.tagline}</h1>
      </div>

      <form onSubmit={submit} className="space-y-6">
        {user ? (
          <div>
            <p className="text-lg">
              {t.playingAs} <bdi className="font-bold">{user.name}</bdi>
            </p>
            <p className="text-muted">
              {t.yourPoints}: <bdi dir="ltr" className="font-bold text-gold">{user.points}</bdi> ·{' '}
              {t.gamesPlayed(user.gamesPlayed)}
            </p>
          </div>
        ) : (
          <NicknameField value={nickname} onChange={setTyped} />
        )}
        <div className="space-y-3">
          <Choice
            label={t.players}
            options={[3, 4]}
            value={players}
            onChange={(n) => setPlayers(n as PlayerCount)}
          />
          <button value="create" className="btn btn-primary w-full" disabled={busy}>
            {t.createRoom}
          </button>
        </div>
        <div className="border-t border-line pt-5">
          <label htmlFor="code" className="mb-1.5 block text-sm text-muted">
            {t.roomCode}
          </label>
          <div className="flex gap-2">
            <input
              id="code"
              dir="ltr"
              className="field uppercase"
              maxLength={5}
              autoComplete="off"
              autoCapitalize="characters"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <button value="join" className="btn shrink-0" disabled={busy || code.trim().length !== 5}>
              {t.joinRoom}
            </button>
          </div>
        </div>
        <p role="alert" className="min-h-6 text-gold">
          {error && t.errors[error]}
        </p>
      </form>
    </div>
  );
}
