'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { accountApi } from '@/lib/api/account';

/** Reminds users whose email Clerk has not verified yet; verification itself happens in Clerk. */
export function AccountBanner() {
  const [unverified, setUnverified] = useState(false);
  useEffect(() => {
    accountApi.get().then((a) => setUnverified(!a.emailVerified)).catch(() => {});
  }, []);
  if (!unverified) return null;
  return (
    <div role="status" className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs sm:text-sm px-4 py-2 text-center">
      Your email address is not verified yet. API keys need a verified email.{' '}
      <Link href="/account" className="font-semibold underline">Verify or resend the link</Link>
    </div>
  );
}
