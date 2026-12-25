import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { AccountService } from '@/server/account/account.service';
import { ReactivateForm } from './form';

export default async function ReactivatePage() {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect('/login');
  const gate = await AccountService.gateState(clerkId);
  if (!gate.known || !gate.deactivated) redirect('/dashboard');
  return <ReactivateForm />;
}
