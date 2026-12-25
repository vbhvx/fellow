import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { BillingService } from '@/server/billing/billing.service';
import { organizationRefSchema } from '@/server/validation/schemas';

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { organizationId } = await parseBody(req, organizationRefSchema);
  return NextResponse.json({ billing: await BillingService.resume(session.userId, organizationId) });
}, { metered: false });
