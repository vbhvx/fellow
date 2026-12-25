import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/server/auth/guard';
import { route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { ApiKeyService } from '@/server/auth/api-keys';

export const DELETE = route<{ keyId: string }>(async (req, { params }) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  await ApiKeyService.revoke(session.userId, params.keyId);
  return NextResponse.json({ ok: true });
}, { metered: false });
