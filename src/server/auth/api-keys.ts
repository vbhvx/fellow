import crypto from 'crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { apiKeys, users } from '@/db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/errors/app-error';
import { enforceRateLimit } from '@/server/security/rate-limit';
import { clerkEmailVerified } from '@/server/account/clerk-admin';
import type { SessionPayload } from './session';

export const API_KEY_PREFIX = 'flw_';
const MAX_ACTIVE_KEYS = 10;

export const hashApiKey = (key: string) => crypto.createHash('sha256').update(key).digest('hex');

export function looksLikeApiKey(token: string): boolean {
  return token.startsWith(API_KEY_PREFIX);
}

/** Resolves a Bearer API key to its owner. Revoked keys and deactivated or deleted users fail. */
export async function authenticateApiKey(key: string): Promise<SessionPayload | null> {
  const [row] = await db
    .select({ id: apiKeys.id, user: users })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(and(eq(apiKeys.keyHash, hashApiKey(key)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row || row.user.deactivatedAt || row.user.deletedAt) return null;
  // Not awaited for correctness: usage stamping must never fail the request.
  db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id)).catch(() => {});
  return { userId: row.user.id, email: row.user.email, name: row.user.name };
}

/** False for unknown, deleted and deactivated users. */
export async function activeUserExists(userId: string): Promise<boolean> {
  const [u] = await db.select({ d: users.deactivatedAt, x: users.deletedAt }).from(users).where(eq(users.id, userId)).limit(1);
  return Boolean(u && !u.d && !u.x);
}

const publicKey = (k: typeof apiKeys.$inferSelect) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  createdAt: k.createdAt,
  lastUsedAt: k.lastUsedAt,
  revokedAt: k.revokedAt,
});

export class ApiKeyService {
  static async list(userId: string) {
    const rows = await db.select().from(apiKeys).where(eq(apiKeys.userId, userId)).orderBy(desc(apiKeys.createdAt));
    return rows.map(publicKey);
  }

  /** Requires a verified email. The plain key is returned once; only its hash is stored. */
  static async create(userId: string, name: string) {
    await enforceRateLimit({ name: 'apikey:create', limit: 10, windowSeconds: 3600 }, userId);
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new NotFoundError('User not found');
    let verified = Boolean(user.emailVerifiedAt);
    if (!verified) {
      // Clerk owns verification; re-check there before refusing.
      verified = (await clerkEmailVerified(user.clerkId)) === true;
      if (verified) await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
    }
    if (!verified) throw new ForbiddenError('Verify your email address before creating API keys');

    const active = await db.select({ id: apiKeys.id }).from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
    if (active.length >= MAX_ACTIVE_KEYS) throw new BadRequestError(`You can have at most ${MAX_ACTIVE_KEYS} active API keys`);

    const key = `${API_KEY_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
    const [row] = await db
      .insert(apiKeys)
      .values({ id: `key_${crypto.randomUUID()}`, userId, name, prefix: key.slice(0, 8), keyHash: hashApiKey(key) })
      .returning();
    return { key, apiKey: publicKey(row) };
  }

  static async revoke(userId: string, keyId: string) {
    const rows = await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id });
    if (rows.length === 0) throw new NotFoundError('API key not found');
  }
}
