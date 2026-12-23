import { useSyncExternalStore } from 'react';
import type { AuthState, Requests } from '@whist/shared/protocol';
import { getSocket, request, sessionStore } from './client';

/** Null until the server has said who this browser is. */
let auth: AuthState | null = null;
const listeners = new Set<() => void>();

function setAuth(next: AuthState) {
  auth = next;
  listeners.forEach((listener) => listener());
}

/** Asks the server who this socket is signed in as. Runs on every connection. */
async function load() {
  const result = await request('auth:session', null);
  // Offline: keep what we know. The next connection asks again.
  if (!result.ok) return;
  // The saved session ran out or was ended in another tab.
  if (!result.data.user && sessionStore.get()) sessionStore.set('');
  setAuth(result.data);
}

/** Fetches the account again, for its new points total. */
export function refreshAuth() {
  void load();
}

export function startAuth() {
  const socket = getSocket();
  socket.on('connect', () => void load());
  if (socket.connected) void load();
}

export function useAuth() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => auth,
  );
}

type SignInEvent = 'auth:login' | 'auth:register' | 'auth:google';

export async function signIn<E extends SignInEvent>(event: E, payload: Requests[E][0]) {
  const result = await request(event, payload);
  if (result.ok) {
    // This socket is signed in now; the saved session signs in later connections and other tabs.
    sessionStore.set(result.data.session);
    setAuth({ googleClientId: null, ...auth, user: result.data.user });
  }
  return result;
}

export async function signOut() {
  await request('auth:logout', null);
  sessionStore.set('');
  setAuth({ googleClientId: null, ...auth, user: null });
}
