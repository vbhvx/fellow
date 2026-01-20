import { NextRequest } from 'next/server';
import { getSessionFromRequest, SessionPayload } from './session';
import { ForbiddenError, UnauthorizedError } from '@/server/errors/app-error';

export async function requireUser(request: NextRequest): Promise<SessionPayload> {
  const user = await getSessionFromRequest(request);
  if (!user) {
    throw new UnauthorizedError('Authentication required');
  }
  return user;
}


/**
 * For account-level changes (API keys, deactivation, deletion): a personal API key must not be
 * able to manage keys or destroy the account that issued it, so these need a browser/Clerk session.
 */
export async function requireInteractiveUser(request: NextRequest): Promise<SessionPayload> {
  if (request.headers.get('authorization')?.startsWith('Bearer flw_')) {
    throw new ForbiddenError('This action needs a signed-in session, not an API key');
  }
  return requireUser(request);
}
