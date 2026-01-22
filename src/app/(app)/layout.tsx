import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { AccountService } from '@/server/account/account.service';
import { getClerkSession } from '@/server/auth/clerk';
import { gateRedirect } from '@/server/account/gate';
import { AccountBanner } from '@/components/AccountBanner';

/**
 * Server-side gate for every signed-in page. Order matters: no session -> login; deactivated ->
 * reactivate; onboarding unfinished -> the current onboarding step. (The middleware already sends
 * logged-out visitors to login with a return-to; this is the defence in depth plus the DB rules.)
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect('/login');

  let gate = await AccountService.gateState(clerkId);
  if (!gate.known) {
    // First request after sign-up: create the local row, then look again.
    await getClerkSession({ allowDeactivated: true });
    gate = await AccountService.gateState(clerkId);
  }
  const to = gateRedirect(gate, 'app');
  if (to) redirect(to);

  return (
    <>
      <AccountBanner />
      {children}
    </>
  );
}
