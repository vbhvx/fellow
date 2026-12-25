import { NextResponse } from 'next/server';
import { requireUser, requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { SupportService } from '@/server/support/support.service';
import { createSupportThreadSchema } from '@/server/validation/schemas';

export const GET = route(async (req) => {
  const session = await requireUser(req);
  return NextResponse.json({ threads: await SupportService.list(session.userId) });
}, { metered: false });

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const input = await parseBody(req, createSupportThreadSchema, 'Invalid message');
  return NextResponse.json(await SupportService.create(session.userId, input), { status: 201 });
}, { metered: false });
