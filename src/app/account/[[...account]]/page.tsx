import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { UserProfile } from '@clerk/nextjs';
import { Navbar } from '@/components/Navbar';

// Identity lives in Clerk: profile, email verification, password, two-factor, active sessions and
// connected accounts are managed by Clerk's own screen. Fellow-specific settings live in /settings.
export default async function AccountPage() {
  const { userId } = await auth();
  if (!userId) redirect('/login');
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 flex justify-center px-4 py-8">
        <UserProfile path="/account" routing="path" />
      </main>
    </div>
  );
}
