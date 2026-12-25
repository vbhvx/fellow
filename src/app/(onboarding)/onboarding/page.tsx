import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { AccountService } from '@/server/account/account.service';

export default async function OnboardingIndex({ searchParams }: { searchParams: { plan?: string } }) {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect('/login');
  const gate = await AccountService.gateState(clerkId);
  if (!gate.known) redirect('/login');
  // The pricing page sends new users here with ?plan=; remember it for the end of onboarding.
  if (searchParams.plan) await AccountService.rememberPlan(gate.userId, searchParams.plan);
  redirect(`/onboarding/${gate.step}`);
}
