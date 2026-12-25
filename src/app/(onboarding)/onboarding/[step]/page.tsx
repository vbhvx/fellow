import { notFound, redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { AccountService, ONBOARDING_STEPS } from '@/server/account/account.service';
import { OnboardingWizard } from './wizard';

export default async function OnboardingStepPage({ params }: { params: { step: string } }) {
  const step = Number(params.step);
  if (!Number.isInteger(step) || step < 1 || step > ONBOARDING_STEPS) notFound();
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect('/login');
  const gate = await AccountService.gateState(clerkId);
  if (!gate.known) redirect('/login');
  // Steps unlock in order: asking for one that is not reachable yet goes to the current one.
  if (step > gate.step) redirect(`/onboarding/${gate.step}`);
  return <OnboardingWizard step={step} />;
}
