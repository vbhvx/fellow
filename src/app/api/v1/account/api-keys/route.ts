import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { ApiKeyService } from '@/server/auth/api-keys';
import { createApiKeySchema } from '@/server/validation/schemas';

export const GET = route(async (req) => {
  const session = await requireInteractiveUser(req);
  return NextResponse.json({ apiKeys: await ApiKeyService.list(session.userId) });
}, { metered: false });

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const { name } = await parseBody(req, createApiKeySchema);
  return NextResponse.json(await ApiKeyService.create(session.userId, name), { status: 201 });
}, { metered: false });
