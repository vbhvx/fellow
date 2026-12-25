import { NextResponse } from 'next/server';
import { route } from '@/server/http/route';
export const dynamic = 'force-dynamic';

import { TEMPLATES } from '@/server/templates/catalog';

// The catalogue is public product information, so no session is needed.
export const GET = route(async () => NextResponse.json({ templates: TEMPLATES }), { metered: false });
