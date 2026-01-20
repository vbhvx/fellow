import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { auth, currentUser } from '@clerk/nextjs/server';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import type { SessionPayload } from './session';

function toSession(user: { id: string; email: string; name: string }): SessionPayload {
  return { userId: user.id, email: user.email, name: user.name };
}

// Maps the signed-in Clerk user onto the local users row that every foreign key points at,
// creating (or linking by email) on first sight. Returns null when there is no Clerk session.
export async function getClerkSession(options: { allowDeactivated?: boolean } = {}): Promise<SessionPayload | null> {
  let clerkId: string | null;
  try {
    ({ userId: clerkId } = await auth());
  } catch {
    // Clerk middleware did not run for this request (tests, workers, no keys configured).
    return null;
  }
  if (!clerkId) return null;

  const [linked] = await db.select().from(users).where(eq(users.clerkId, clerkId)).limit(1);
  if (linked) {
    // Deactivated accounts keep their data but cannot use the API until reactivated.
    if (linked.deletedAt || (linked.deactivatedAt && !options.allowDeactivated)) return null;
    return toSession(linked);
  }

  const clerkUser = await currentUser();
  const email = clerkUser?.primaryEmailAddress?.emailAddress?.toLowerCase();
  if (!clerkUser || !email) return null;
  const name =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ') || clerkUser.username || email.split('@')[0];

  // Adopt an existing account with the same email so prior orgs and projects carry over.
  const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const verified = clerkUser.primaryEmailAddress?.verification?.status === 'verified';
  if (byEmail) {
    if (byEmail.deletedAt) return null;
    const [updated] = await db.update(users).set({ clerkId, ...(verified ? { emailVerifiedAt: new Date() } : {}) }).where(eq(users.id, byEmail.id)).returning();
    return toSession(updated);
  }

  await db
    .insert(users)
    .values({ id: `usr_${crypto.randomUUID()}`, email, name, clerkId, emailVerifiedAt: verified ? new Date() : null })
    .onConflictDoNothing();
  const [created] = await db.select().from(users).where(eq(users.clerkId, clerkId)).limit(1);
  return created ? toSession(created) : null;
}
