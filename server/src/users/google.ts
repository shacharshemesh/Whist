import { OAuth2Client } from 'google-auth-library';

/** What a verified Google sign-in tells us. */
export interface GoogleProfile {
  /** Google's id for the account; never changes. */
  googleId: string;
  email: string | null;
  /** Google has confirmed the person owns the email. */
  emailVerified: boolean;
  name: string | null;
}

export const GOOGLE_VERIFIER = Symbol('GOOGLE_VERIFIER');

export interface GoogleVerifier {
  /** The OAuth client id the browser's sign-in button uses, or null when Google sign-in isn't set up. */
  clientId: string | null;
  /** The profile in a credential from Google's sign-in button, or null if it isn't genuine, is expired or is for another app. */
  verify(credential: string): Promise<GoogleProfile | null>;
}

/** Checks credentials against Google's signing keys, for the client id in GOOGLE_CLIENT_ID. */
export function googleVerifier(clientId = process.env.GOOGLE_CLIENT_ID || null): GoogleVerifier {
  const client = new OAuth2Client();
  return {
    clientId,
    async verify(credential) {
      if (!clientId) return null;
      try {
        const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
        const payload = ticket.getPayload();
        if (!payload?.sub) return null;
        return {
          googleId: payload.sub,
          email: payload.email?.toLowerCase() ?? null,
          emailVerified: payload.email_verified === true,
          name: payload.name ?? payload.given_name ?? null,
        };
      } catch {
        return null;
      }
    },
  };
}
