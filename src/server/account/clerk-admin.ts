import { logger } from '@/server/observability/logger';

/** Clerk's backend API is only usable when the secret key is configured. Never read or logged here. */
export function clerkBackendConfigured(): boolean {
  return Boolean(process.env.CLERK_SECRET_KEY);
}

export type ClerkOutcome = 'done' | 'skipped' | 'failed';

/** Revokes every active Clerk session of a user ("sign out everywhere"). Best effort. */
export async function revokeClerkSessions(clerkId: string | null): Promise<ClerkOutcome> {
  if (!clerkId || !clerkBackendConfigured()) return 'skipped';
  try {
    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    const { data } = await client.sessions.getSessionList({ userId: clerkId, status: 'active' });
    await Promise.all(data.map((s) => client.sessions.revokeSession(s.id)));
    return 'done';
  } catch (err) {
    logger.warn('clerk session revoke failed', { err });
    return 'failed';
  }
}

/** Deletes the identity in Clerk. Best effort: callers report the outcome instead of failing. */
export async function deleteClerkUser(clerkId: string | null): Promise<ClerkOutcome> {
  if (!clerkId || !clerkBackendConfigured()) return 'skipped';
  try {
    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    await client.users.deleteUser(clerkId);
    return 'done';
  } catch (err) {
    logger.warn('clerk user delete failed', { err });
    return 'failed';
  }
}

/** Whether Clerk reports the primary email as verified; null when it cannot be determined. */
export async function clerkEmailVerified(clerkId: string | null): Promise<boolean | null> {
  if (!clerkId || !clerkBackendConfigured()) return null;
  try {
    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    const user = await client.users.getUser(clerkId);
    const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId);
    return primary?.verification?.status === 'verified';
  } catch (err) {
    logger.warn('clerk email check failed', { err });
    return null;
  }
}
