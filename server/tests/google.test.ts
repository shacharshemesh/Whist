import { expect, it } from 'vitest';
import { googleVerifier } from '../src/users/google';

it('refuses credentials that are not genuine Google tokens', async () => {
  const verifier = googleVerifier('test-client-id.apps.googleusercontent.com');
  expect(await verifier.verify('not a token')).toBeNull();
  expect(await verifier.verify('aaa.bbb.ccc')).toBeNull();
});

it('is off without a client id', async () => {
  const verifier = googleVerifier(null);
  expect(verifier.clientId).toBeNull();
  expect(await verifier.verify('aaa.bbb.ccc')).toBeNull();
});
