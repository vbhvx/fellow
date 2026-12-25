import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { BillingService } from '@/server/billing/billing.service';

export const DELETE = route<{ cardId: string }>(async (req, { params }) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  await BillingService.removeCard(session.userId, params.cardId);
  return NextResponse.json({ ok: true });
}, { metered: false });
