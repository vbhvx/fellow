import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';
import { planChoiceSchema } from '@/server/validation/schemas';

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { plan } = await parseBody(req, planChoiceSchema);
  await AccountService.rememberPlan(session.userId, plan);
  return NextResponse.json({ ok: true });
}, { metered: false });
