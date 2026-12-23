import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLanguage } from '@/i18n';

/** The parts of Google's sign-in script (Google Identity Services) used here. */
interface GoogleIdentity {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

let loading: Promise<void> | null = null;

/** Loads Google's script once, when the first button needs it. */
function loadGoogle() {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error('Google sign-in could not load'));
    };
    document.head.append(script);
  });
  return loading;
}

/** Google's own "Continue with Google" button. Gives the credential to send to the server. */
export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const { t, language } = useLanguage();
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const handle = useEffectEvent(onCredential);

  useEffect(() => {
    let active = true;
    loadGoogle().then(
      () => {
        const parent = container.current;
        if (!active || !parent || !window.google) return;
        window.google.accounts.id.initialize({ client_id: clientId, callback: ({ credential }) => handle(credential) });
        parent.replaceChildren();
        window.google.accounts.id.renderButton(parent, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: language,
          // Google draws the button at a fixed width, at most 400 pixels.
          width: Math.min(400, parent.offsetWidth),
        });
      },
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [clientId, language]);

  if (failed) return <p className="text-sm text-muted">{t.googleUnavailable}</p>;
  return <div ref={container} className="flex min-h-11 justify-center" />;
}
