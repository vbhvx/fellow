'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { AccountNav } from '@/components/AccountNav';
import { ErrorAlert } from '@/components/ErrorAlert';
import { errorMessage } from '@/lib/api/client';
import { accountApi, type Account, type ApiKeyRow } from '@/lib/api/account';
import { card, input, label, primaryBtn, ghostBtn } from '@/components/ui';

export default function SecurityPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, k] = await Promise.all([accountApi.get(), accountApi.apiKeys()]);
      setAccount(a); setKeys(k);
    } catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await accountApi.createApiKey(name.trim());
      setFresh(r.key); setName(''); await load();
    } catch (err) { setError(errorMessage(err)); }
  };
  const revoke = async (id: string) => {
    try { await accountApi.revokeApiKey(id); await load(); } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Security</h1>
        <AccountNav current="/security" />
        {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

        <section className={card}>
          <h2 className="font-semibold text-slate-900">Sign-in security</h2>
          <p className="text-sm text-slate-500">Your password, two-factor authentication (authenticator app and backup codes), connected accounts and active sessions are managed by Clerk, our sign-in provider. You can change the password or sign out other devices there.</p>
          <p className="text-sm text-slate-700">Email: {account?.email ?? '...'} {account && <span className={account.emailVerified ? 'text-emerald-600' : 'text-amber-600'}>({account.emailVerified ? 'verified' : 'not verified'})</span>}</p>
          <Link href="/account" className={`${ghostBtn} inline-block`}>Open account and security profile</Link>
        </section>

        <section className={card}>
          <h2 className="font-semibold text-slate-900">API keys</h2>
          <p className="text-sm text-slate-500">Send a key as <code className="text-xs bg-slate-100 px-1 rounded">Authorization: Bearer flw_...</code>. Keys act as you. They need a verified email and stop working while your account is deactivated.</p>
          {fresh && (
            <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-sm">
              <p className="font-semibold text-emerald-800">Copy your key now. It is not shown again.</p>
              <code className="block break-all text-xs mt-1" data-testid="new-api-key">{fresh}</code>
            </div>
          )}
          <form onSubmit={create} className="flex gap-2 items-end">
            <div className="flex-1"><label className={label} htmlFor="key-name">Key name</label><input id="key-name" required maxLength={100} className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="CI pipeline" /></div>
            <button className={primaryBtn}>Create key</button>
          </form>
          {keys.length === 0 ? <p className="text-sm text-slate-500">No API keys yet.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center justify-between py-2">
                  <span><span className="font-medium text-slate-900">{k.name}</span> <code className="text-xs text-slate-400">{k.prefix}...</code>
                    <span className="block text-xs text-slate-400">Created {new Date(k.createdAt).toLocaleDateString()}{k.lastUsedAt ? `, last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : ', never used'}{k.revokedAt ? ', revoked' : ''}</span></span>
                  {!k.revokedAt && <button className="text-xs text-rose-600 hover:underline" onClick={() => revoke(k.id)}>Revoke</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
