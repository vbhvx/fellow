import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';
import { confirmSchema } from '@/server/validation/schemas';
import { ValidationError } from '@/server/errors/app-error';
import { enforceRateLimit } from '@/server/security/rate-limit';

// Typed confirmation instead of a password: Clerk owns credentials, so the user retypes their email.
export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  await enforceRateLimit({ name: 'account:destructive', limit: 10, windowSeconds: 3600 }, session.userId);
  const { confirm } = await parseBody(req, confirmSchema);
  if (confirm.trim().toLowerCase() !== session.email.toLowerCase()) {
    throw new ValidationError('Confirmation does not match', { confirm: ['Type your account email to confirm'] });
  }
  return NextResponse.json({ ok: true, ...(await AccountService.deactivate(session.userId)) });
}, { metered: false });
