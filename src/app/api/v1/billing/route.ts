import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseQuery, route } from '@/server/http/route';
export const dynamic = 'force-dynamic';

import { BillingService } from '@/server/billing/billing.service';
import { organizationRefSchema } from '@/server/validation/schemas';

export const GET = route(async (req) => {
  const session = await requireInteractiveUser(req);
  const { organizationId } = parseQuery(req, organizationRefSchema);
  return NextResponse.json({ billing: await BillingService.get(session.userId, organizationId) });
}, { metered: false });
