import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { UsageService } from '@/server/usage/usage.service';
import { route } from '@/server/http/route';

export const dynamic = 'force-dynamic';

// Not metered: an organization that has spent its daily API allowance must still be able to see why.
export const GET = route<{ organizationId: string }>(
  async (req, { params }) => {
    const session = await requireUser(req);
    const usage = await UsageService.getUsageSummary(session.userId, params.organizationId);
    return NextResponse.json({ usage });
  },
  { metered: false }
);
