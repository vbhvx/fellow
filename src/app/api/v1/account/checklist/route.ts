import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { route } from '@/server/http/route';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';

export const GET = route(async (req) => {
  const session = await requireUser(req);
  return NextResponse.json({ checklist: await AccountService.getChecklist(session.userId) });
}, { metered: false });
