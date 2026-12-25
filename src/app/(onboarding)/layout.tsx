import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { AccountService } from '@/server/account/account.service';
import { gateRedirect } from '@/server/account/gate';
import { getClerkSession } from '@/server/auth/clerk';

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect('/login');
  let gate = await AccountService.gateState(clerkId);
  if (!gate.known) {
    await getClerkSession({ allowDeactivated: true });
    gate = await AccountService.gateState(clerkId);
  }
  const to = gateRedirect(gate, 'onboarding');
  if (to) redirect(to);
  return <div className="min-h-screen bg-slate-50">{children}</div>;
}
