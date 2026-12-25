import { NextRequest } from 'next/server';
import { ForbiddenError } from '@/server/errors/app-error';

/**
 * CSRF guard for state-changing account endpoints that accept cookie sessions. A browser always
 * sends Origin on cross-site POST/PUT/PATCH/DELETE; when present it must match the request host.
 * Requests without Origin (curl, server-to-server with a Bearer key) are not browser CSRF vectors.
 */
export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ForbiddenError('Cross-site request rejected');
  }
  if (!host || originHost !== host) throw new ForbiddenError('Cross-site request rejected');
}
