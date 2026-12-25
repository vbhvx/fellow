import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  await AccountService.finishOnboarding(session.userId);
  return NextResponse.json({ ok: true });
}, { metered: false });
