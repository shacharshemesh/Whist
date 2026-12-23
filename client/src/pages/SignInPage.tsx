import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { GoogleButton } from '@/components/GoogleButton';
import { useLanguage } from '@/i18n';
import { signIn, useAuth } from '@/lib/auth';
import type { RequestError } from '@/lib/client';

/** Where to go afterwards: a page of this site only, never another site. */
function safeNext(next: string | null) {
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}

export function SignInPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const auth = useAuth();
  const user = auth?.user;
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const registering = mode === 'register';

  // Signed in, here or in another tab: carry on to where the player was going.
  useEffect(() => {
    if (user) void navigate(next, { replace: true });
  }, [user, next, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = registering
      ? await signIn('auth:register', { name: name.trim(), email, password })
      : await signIn('auth:login', { email, password });
    if (!result.ok) setError(result.error);
    setBusy(false);
  }

  return (
    <div className="m-auto w-full max-w-sm space-y-6 py-6">
      <h1 className="text-2xl font-bold">{registering ? t.createAccount : t.signIn}</h1>
      {auth?.googleClientId && (
        <>
          <GoogleButton
            clientId={auth.googleClientId}
            onCredential={async (credential) => {
              setError(null);
              const result = await signIn('auth:google', { credential });
              if (!result.ok) setError(result.error);
            }}
          />
          <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            {t.or}
          </p>
        </>
      )}
      <form onSubmit={submit} className="space-y-4">
        {registering && (
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{t.name}</span>
            <input
              className="field"
              dir="auto"
              required
              maxLength={20}
              autoComplete="nickname"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <span className="mt-1.5 block text-sm text-muted">{t.nameHint}</span>
          </label>
        )}
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">{t.email}</span>
          <input
            className="field"
            dir="ltr"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">{t.password}</span>
          <input
            className="field"
            dir="ltr"
            type="password"
            required
            minLength={registering ? 8 : 1}
            maxLength={200}
            autoComplete={registering ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {registering && <span className="mt-1.5 block text-sm text-muted">{t.passwordHint}</span>}
        </label>
        <button className="btn btn-primary w-full" disabled={busy}>
          {registering ? t.createAccount : t.signIn}
        </button>
        <p role="alert" className="min-h-6 text-gold">
          {error && t.errors[error]}
        </p>
      </form>

      <p className="text-muted">
        {registering ? t.haveAccount : t.noAccount}{' '}
        <button
          type="button"
          className="font-medium text-paper underline underline-offset-4"
          onClick={() => {
            setMode(registering ? 'login' : 'register');
            setError(null);
          }}
        >
          {registering ? t.signIn : t.createAccount}
        </button>
      </p>
      <Link to={next} className="btn w-full">
        {t.playAsGuest}
      </Link>
    </div>
  );
}
