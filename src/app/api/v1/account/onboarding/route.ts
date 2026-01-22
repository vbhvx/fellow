import { NextResponse } from 'next/server';
import { requireUser, requireInteractiveUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { AccountService } from '@/server/account/account.service';
import { onboardingStepSchema } from '@/server/validation/schemas';

export const GET = route(async (req) => {
  const session = await requireUser(req);
  return NextResponse.json({ onboarding: await AccountService.getOnboarding(session.userId) });
}, { metered: false });

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const session = await requireInteractiveUser(req);
  const input = await parseBody(req, onboardingStepSchema, 'Invalid onboarding input');
  let result: unknown = {};
  if (input.step === 1) await AccountService.saveProfileStep(session.userId, input);
  else if (input.step === 2) await AccountService.savePreferencesStep(session.userId, input);
  else result = await AccountService.saveConfigurationStep(session.userId, input);
  return NextResponse.json({ ok: true, ...(result as object) });
});
