import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { BillingService } from '@/server/billing/billing.service';
import { changePlanSchema } from '@/server/validation/schemas';

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { organizationId, plan } = await parseBody(req, changePlanSchema);
  return NextResponse.json({ billing: await BillingService.changePlan(session.userId, organizationId, plan) });
}, { metered: false });
