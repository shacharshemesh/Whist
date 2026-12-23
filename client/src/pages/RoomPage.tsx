import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Lobby } from '@/components/Lobby';
import { NicknameField } from '@/components/NicknameField';
import { Table } from '@/components/Table';
import { useLanguage } from '@/i18n';
import { refreshAuth, useAuth } from '@/lib/auth';
import { nicknameStore, request, watchRoom, type RequestError, type Send } from '@/lib/client';
import type { RoomView } from '@whist/shared/protocol';

export function RoomPage() {
  const { t } = useLanguage();
  const code = useParams<'code'>().code!.toUpperCase();
  const auth = useAuth();
  const saved = nicknameStore.use();

  // Until the server says whether this browser is signed in, it isn't known which name to join with.
  if (!auth) return <p className="m-auto text-muted">{t.connecting}</p>;
  const nickname = auth.user?.name ?? saved;
  if (!nickname) return <AskNickname code={code} />;
  return <Room key={code} code={code} nickname={nickname} />;
}

function AskNickname({ code }: { code: string }) {
  const { t } = useLanguage();
  const [value, setValue] = useState('');
  return (
    <form
      className="m-auto w-full max-w-sm space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) nicknameStore.set(value.trim());
      }}
    >
      <h1 className="text-2xl font-bold">
        {t.joinRoom} <bdi dir="ltr">{code}</bdi>
      </h1>
      <NicknameField value={value} onChange={setValue} />
      <button className="btn btn-primary w-full">{t.joinRoom}</button>
      <Link to={`/signin?next=${encodeURIComponent(`/room/${code}`)}`} className="block text-center text-muted underline underline-offset-4">
        {t.orSignIn}
      </Link>
    </form>
  );
}

function Room({ code, nickname }: { code: string; nickname: string }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const signedIn = !!useAuth()?.user;
  const [room, setRoom] = useState<RoomView | null>(null);
  const [online, setOnline] = useState(false);
  const [joinError, setJoinError] = useState<RequestError | null>(null);
  const [error, setError] = useState<RequestError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      watchRoom(code, nickname, {
        // A state for another room can still arrive right after switching rooms.
        state: (next) => next.code === code && setRoom(next),
        online: setOnline,
        error: setJoinError,
      }),
    [code, nickname],
  );

  // The game's points have just been added to the total.
  const over = room?.game?.phase === 'gameOver';
  useEffect(() => {
    if (over && signedIn) refreshAuth();
  }, [over, signedIn]);

  const send: Send = useCallback(async (event, payload) => {
    setBusy(true);
    setError(null);
    const result = await request(event, payload);
    if (!result.ok) setError(result.error);
    setBusy(false);
  }, []);

  async function leave() {
    if (room?.game && room.game.phase !== 'gameOver' && !confirm(signedIn ? t.leaveConfirmSignedIn : t.leaveConfirm)) return;
    await request('room:leave', null);
    navigate('/');
  }

  if (joinError) {
    return (
      <div className="m-auto space-y-5 text-center">
        <p role="alert" className="text-xl">
          {t.errors[joinError]}
        </p>
        <Link to="/" className="btn btn-primary">
          {t.home}
        </Link>
      </div>
    );
  }
  if (!room) return <p className="m-auto text-muted">{t.connecting}</p>;

  const notice = !online ? t.reconnecting : error && t.errors[error];
  return (
    <>
      {notice && (
        <p
          role="alert"
          className="fixed inset-x-3 top-3 z-20 mx-auto max-w-md rounded-lg bg-gold px-4 py-2.5 text-center font-medium text-ink"
        >
          {notice}
        </p>
      )}
      {room.game ? (
        <Table room={room} game={room.game} busy={busy || !online} send={send} onLeave={leave} />
      ) : (
        <Lobby room={room} busy={busy || !online} send={send} onLeave={leave} />
      )}
    </>
  );
}
