import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLanguage } from '@/i18n';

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
