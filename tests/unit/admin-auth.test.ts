import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  passwordValidationError,
  verifyPassword,
} from '../../packages/database/src/index.js';
import {
  clearSessionCookie,
  createSessionCookie,
  LoginAttemptLimiter,
  sessionTokenFromCookie,
} from '../../apps/api/src/auth.js';

describe('administrator authentication', () => {
  it('hashes passwords with a unique salt and verifies them in constant-time form', async () => {
    const first = await hashPassword('a sufficiently long passphrase');
    const second = await hashPassword('a sufficiently long passphrase');

    expect(first).not.toBe(second);
    expect(first).not.toContain('a sufficiently long passphrase');
    await expect(verifyPassword('a sufficiently long passphrase', first)).resolves.toBe(true);
    await expect(verifyPassword('the wrong password', first)).resolves.toBe(false);
  }, 90_000);

  it('enforces the new-password length policy', () => {
    expect(passwordValidationError('too-short')).toContain('12');
    expect(passwordValidationError('a secure passphrase')).toBeNull();
  });

  it('rejects malformed or unreasonably expensive stored hashes', async () => {
    await expect(verifyPassword('anything', 'not-a-password-hash')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'scrypt$999999999$8$1$c2FsdA$aGFzaA')).resolves.toBe(
      false,
    );
  });

  it('creates an HttpOnly same-site session cookie and can recover its token', () => {
    const token = 'a'.repeat(43);
    const cookie = createSessionCookie(token, new Date(Date.now() + 60_000));

    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(sessionTokenFromCookie(cookie)).toBe(token);
    expect(clearSessionCookie()).toContain('Max-Age=0');
  });

  it('temporarily blocks a login key after five failed attempts', () => {
    const limiter = new LoginAttemptLimiter();
    const now = Date.now();
    for (let attempt = 0; attempt < 5; attempt += 1) limiter.recordFailure('client:user', now);

    expect(limiter.canAttempt('client:user', now)).toMatchObject({ allowed: false });
    expect(limiter.canAttempt('client:user', now + 16 * 60 * 1_000)).toEqual({ allowed: true });
  });
});
