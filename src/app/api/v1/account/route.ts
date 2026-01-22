import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';
import { updateSettingsSchema } from '@/server/validation/schemas';

export const GET = route(async (req) => {
  const session = await requireUser(req);
  return NextResponse.json({ account: await AccountService.getAccount(session.userId) });
}, { metered: false });

export const PATCH = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireUser(req);
  const input = await parseBody(req, updateSettingsSchema, 'Invalid settings');
  return NextResponse.json({ account: await AccountService.updateSettings(session.userId, input) });
}, { metered: false });
