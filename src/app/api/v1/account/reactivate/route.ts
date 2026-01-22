import { NextResponse } from 'next/server';
import { route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';
import { getClerkSession } from '@/server/auth/clerk';
import { UnauthorizedError } from '@/server/errors/app-error';

// The one account endpoint that works while deactivated (every other path refuses the session).
export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await getClerkSession({ allowDeactivated: true });
  if (!session) throw new UnauthorizedError('Sign in to reactivate your account');
  await AccountService.reactivate(session.userId);
  return NextResponse.json({ ok: true });
}, { metered: false });
