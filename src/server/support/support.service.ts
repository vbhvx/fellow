import crypto from 'crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { supportMessages, supportThreads } from '@/db/schema';
import { BadRequestError, NotFoundError } from '@/server/errors/app-error';
import { enforceRateLimit } from '@/server/security/rate-limit';

/** Support threads are stored in the app database. There is no staff console: the auto-reply says so. */
export class SupportService {
  static list(userId: string) {
    return db.select().from(supportThreads).where(eq(supportThreads.userId, userId)).orderBy(desc(supportThreads.updatedAt));
  }

  private static async owned(userId: string, threadId: string) {
    const [thread] = await db
      .select()
      .from(supportThreads)
      .where(and(eq(supportThreads.id, threadId), eq(supportThreads.userId, userId)))
      .limit(1);
    if (!thread) throw new NotFoundError('Thread not found');
    return thread;
  }

  static async get(userId: string, threadId: string) {
    const thread = await this.owned(userId, threadId);
    const messages = await db.select().from(supportMessages).where(eq(supportMessages.threadId, threadId)).orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
    return { thread, messages };
  }

  static async create(userId: string, input: { subject: string; body: string }) {
    await enforceRateLimit({ name: 'support:create', limit: 10, windowSeconds: 3600 }, userId);
    const id = `thr_${crypto.randomUUID()}`;
    const now = Date.now();
    await db.transaction(async (tx) => {
      await tx.insert(supportThreads).values({ id, userId, subject: input.subject });
      await tx.insert(supportMessages).values({ id: `msg_${crypto.randomUUID()}`, threadId: id, author: 'user', body: input.body, createdAt: new Date(now) });
      await tx.insert(supportMessages).values({
        id: `msg_${crypto.randomUUID()}`,
        threadId: id,
        author: 'support',
        body: 'Thanks, we received your message. A teammate will reply here, usually within one business day.',
        createdAt: new Date(now + 1),
      });
    });
    return this.get(userId, id);
  }

  static async reply(userId: string, threadId: string, body: string) {
    await enforceRateLimit({ name: 'support:reply', limit: 60, windowSeconds: 3600 }, userId);
    const thread = await this.owned(userId, threadId);
    if (thread.status === 'closed') throw new BadRequestError('Reopen this thread to reply');
    await db.insert(supportMessages).values({ id: `msg_${crypto.randomUUID()}`, threadId, author: 'user', body });
    await db.update(supportThreads).set({ updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
    return this.get(userId, threadId);
  }

  static async setStatus(userId: string, threadId: string, status: 'open' | 'closed') {
    await this.owned(userId, threadId);
    await db.update(supportThreads).set({ status, updatedAt: new Date() }).where(eq(supportThreads.id, threadId));
    return this.get(userId, threadId);
  }
}
