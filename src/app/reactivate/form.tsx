'use client';

import { useState } from 'react';
import { useClerk } from '@clerk/nextjs';
import { errorMessage } from '@/lib/api/client';
import { accountApi } from '@/lib/api/account';

export function ReactivateForm() {
  const { signOut } = useClerk();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reactivate = async () => {
    setBusy(true);
    setError(null);
    try {
      await accountApi.reactivate();
      window.location.assign('/dashboard');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-8 text-center space-y-4">
        <h1 className="text-lg font-bold text-slate-900">Your account is deactivated</h1>
        <p className="text-sm text-slate-500">Your data is kept and your API keys are paused. Reactivate to pick up where you left off.</p>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <button onClick={reactivate} disabled={busy} className="w-full px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
          {busy ? 'Reactivating...' : 'Reactivate and continue'}
        </button>
        <button onClick={() => signOut({ redirectUrl: '/login' })} className="text-xs text-slate-500 hover:text-slate-800">Sign out instead</button>
      </div>
    </div>
  );
}
