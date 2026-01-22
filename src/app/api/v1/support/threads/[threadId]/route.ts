import { NextResponse } from 'next/server';
import { requireUser, requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { SupportService } from '@/server/support/support.service';
import { supportReplySchema, supportStatusSchema } from '@/server/validation/schemas';

export const GET = route<{ threadId: string }>(async (req, { params }) => {
  const session = await requireUser(req);
  return NextResponse.json(await SupportService.get(session.userId, params.threadId));
}, { metered: false });

export const POST = route<{ threadId: string }>(async (req, { params }) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { body } = await parseBody(req, supportReplySchema, 'Invalid message');
  return NextResponse.json(await SupportService.reply(session.userId, params.threadId, body));
}, { metered: false });

export const PATCH = route<{ threadId: string }>(async (req, { params }) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { status } = await parseBody(req, supportStatusSchema);
  return NextResponse.json(await SupportService.setStatus(session.userId, params.threadId, status));
}, { metered: false });
