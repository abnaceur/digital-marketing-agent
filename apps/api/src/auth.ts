import { createHash, randomBytes } from 'node:crypto';
import { hashPassword, passwordValidationError, prisma, verifyPassword } from '@1122/database';

export const SESSION_COOKIE_NAME = '1122_marketing_session';

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  displayName: string;
  role: string;
  mustChangePassword: boolean;
}

interface LoginAttempt {
  failures: number;
  firstFailureAt: number;
  blockedUntil: number;
}

export class LoginAttemptLimiter {
  private readonly attempts = new Map<string, LoginAttempt>();

  canAttempt(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds?: number } {
    const attempt = this.attempts.get(key);
    if (!attempt || attempt.blockedUntil <= now) return { allowed: true };
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((attempt.blockedUntil - now) / 1_000)),
    };
  }

  recordFailure(key: string, now = Date.now()): void {
    this.prune(now);
    const current = this.attempts.get(key);
    const withinWindow = current && now - current.firstFailureAt < 15 * 60 * 1_000;
    const failures = withinWindow ? current.failures + 1 : 1;
    this.attempts.set(key, {
      failures,
      firstFailureAt: withinWindow ? current.firstFailureAt : now,
      blockedUntil: failures >= 5 ? now + 15 * 60 * 1_000 : 0,
    });
  }

  recordSuccess(key: string): void {
    this.attempts.delete(key);
  }

  private prune(now: number): void {
    if (this.attempts.size < 500) return;
    for (const [key, attempt] of this.attempts) {
      if (now - Math.max(attempt.firstFailureAt, attempt.blockedUntil) > 30 * 60 * 1_000) {
        this.attempts.delete(key);
      }
    }
  }
}

let dummyHash: Promise<string> | undefined;

export async function loginAdmin(
  email: string,
  password: string,
): Promise<{ user: AuthenticatedAdmin; token: string; expiresAt: Date } | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.adminUser.findUnique({ where: { email: normalizedEmail } });
  dummyHash ??= hashPassword(randomBytes(32).toString('base64url'));
  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !user.active || !passwordMatches) return null;

  const session = sessionMaterial();
  await prisma.$transaction([
    prisma.adminSession.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
    prisma.adminSession.create({
      data: {
        tokenHash: hashSessionToken(session.token),
        userId: user.id,
        expiresAt: session.expiresAt,
      },
    }),
    prisma.adminUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
  ]);
  return { user: publicAdmin(user), ...session };
}

export async function authenticatedAdmin(
  cookieHeader: string | undefined,
): Promise<{ user: AuthenticatedAdmin; token: string } | null> {
  const token = sessionTokenFromCookie(cookieHeader);
  if (!token) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: true },
  });
  if (!session || !session.user.active || session.expiresAt <= new Date()) {
    if (session)
      await prisma.adminSession.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1_000) {
    await prisma.adminSession
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }
  return { user: publicAdmin(session.user), token };
}

export async function logoutAdmin(cookieHeader: string | undefined): Promise<void> {
  const token = sessionTokenFromCookie(cookieHeader);
  if (!token) return;
  await prisma.adminSession.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}

export async function changeAdminPassword(input: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<
  | { ok: true; user: AuthenticatedAdmin; token: string; expiresAt: Date }
  | { ok: false; error: string }
> {
  const validationError = passwordValidationError(input.newPassword);
  if (validationError) return { ok: false, error: validationError };
  const user = await prisma.adminUser.findUnique({ where: { id: input.userId } });
  if (!user || !user.active || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
    return { ok: false, error: 'The current password is incorrect.' };
  }
  if (await verifyPassword(input.newPassword, user.passwordHash)) {
    return { ok: false, error: 'Choose a password you have not already used.' };
  }

  const passwordHash = await hashPassword(input.newPassword);
  const nextSession = sessionMaterial();
  const updated = await prisma.$transaction(async (tx) => {
    const nextUser = await tx.adminUser.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    await tx.adminSession.deleteMany({ where: { userId: user.id } });
    await tx.adminSession.create({
      data: {
        tokenHash: hashSessionToken(nextSession.token),
        userId: user.id,
        expiresAt: nextSession.expiresAt,
      },
    });
    return nextUser;
  });
  return { ok: true, user: publicAdmin(updated), ...nextSession };
}

export function createSessionCookie(token: string, expiresAt: Date): string {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1_000));
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    `Expires=${expiresAt.toUTCString()}`,
    ...(secureCookies() ? ['Secure'] : []),
  ].join('; ');
}

export function clearSessionCookie(): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    ...(secureCookies() ? ['Secure'] : []),
  ].join('; ');
}

export function sessionTokenFromCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== SESSION_COOKIE_NAME) continue;
    try {
      const token = decodeURIComponent(part.slice(separator + 1).trim());
      return /^[A-Za-z0-9_-]{40,100}$/u.test(token) ? token : null;
    } catch {
      return null;
    }
  }
  return null;
}

function sessionMaterial(): { token: string; expiresAt: Date } {
  const hours = Math.min(168, Math.max(1, Number(process.env.ADMIN_SESSION_HOURS ?? 12) || 12));
  return {
    token: randomBytes(32).toString('base64url'),
    expiresAt: new Date(Date.now() + hours * 60 * 60 * 1_000),
  };
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function secureCookies(): boolean {
  if (process.env.AUTH_COOKIE_SECURE !== undefined) {
    return process.env.AUTH_COOKIE_SECURE === 'true';
  }
  return process.env.NODE_ENV === 'production';
}

function publicAdmin(user: {
  id: string;
  email: string;
  displayName: string;
  role: string;
  mustChangePassword: boolean;
}): AuthenticatedAdmin {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
}
