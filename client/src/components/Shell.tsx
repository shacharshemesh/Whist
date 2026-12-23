import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useLanguage } from '@/i18n';
import { signOut, useAuth } from '@/lib/auth';

export function Shell({ children }: { children: ReactNode }) {
  const { language, dir, t, setLanguage } = useLanguage();

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-3 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-2">
        <Link to="/" className="text-xl font-bold">
          {t.title}
        </Link>
        <nav className="flex items-center gap-1">
          <Account />
          <button
            className="min-h-11 rounded-lg px-3 hover:bg-felt-light"
            lang={language === 'he' ? 'en' : 'he'}
            onClick={() => setLanguage(language === 'he' ? 'en' : 'he')}
          >
            {language === 'he' ? 'English' : 'עברית'}
          </button>
        </nav>
      </header>
      <main className="flex flex-1 flex-col pb-4">{children}</main>
    </div>
  );
}

/** The signed-in account, or a way to sign in. */
function Account() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const auth = useAuth();
  if (!auth || pathname === '/signin') return null;
  if (!auth.user) {
    return (
      <Link to={`/signin?next=${encodeURIComponent(pathname)}`} className="flex min-h-11 items-center rounded-lg px-3 hover:bg-felt-light">
        {t.signIn}
      </Link>
    );
  }
  // In a game the seat belongs to the account, so signing out there would lose it.
  const inRoom = pathname.startsWith('/room/');
  return (
    <>
      <span className="flex items-center gap-2 px-2">
        <bdi className="max-w-32 truncate font-medium">{auth.user.name}</bdi>
        <span dir="ltr" className="rounded bg-felt-deep px-1.5 text-sm text-gold tabular-nums" title={t.yourPoints}>
          {auth.user.points}
        </span>
      </span>
      {!inRoom && (
        <button className="min-h-11 rounded-lg px-3 hover:bg-felt-light" onClick={() => void signOut()}>
          {t.signOut}
        </button>
      )}
    </>
  );
}
