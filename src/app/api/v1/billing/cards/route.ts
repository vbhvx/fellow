import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { BillingService } from '@/server/billing/billing.service';
import { addCardSchema } from '@/server/validation/schemas';

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const input = await parseBody(req, addCardSchema, 'Invalid card');
  return NextResponse.json({ card: await BillingService.addCard(session.userId, input) }, { status: 201 });
}, { metered: false });
