import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { parseQuery, route } from '@/server/http/route';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { InsightsService, INSIGHT_RANGES } from '@/server/services/insights.service';

const query = z.object({ days: z.coerce.number().refine((n) => (INSIGHT_RANGES as readonly number[]).includes(n), 'days must be 7, 14, 30 or 90').default(30) });

export const GET = route<{ organizationId: string }>(async (req, { params }) => {
  const session = await requireUser(req);
  const { days } = parseQuery(req, query);
  return NextResponse.json({ insights: await InsightsService.get(session.userId, params.organizationId, days) });
});
