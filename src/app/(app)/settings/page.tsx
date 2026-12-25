'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useClerk } from '@clerk/nextjs';
import { BookOpen, Building2, Code2, LogOut, UserCircle } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { AccountNav } from '@/components/AccountNav';
import { accountApi, type Account } from '@/lib/api/account';
import { errorMessage } from '@/lib/api/client';
import { card, input, label, primaryBtn, dangerBtn, ghostBtn } from '@/components/ui';
import { authApi, organizationsApi } from '@/lib/api/endpoints';
import type { Organization, User } from '@/lib/api/types';

const readableRole = (r: string) => r.charAt(0).toUpperCase() + r.slice(1);

export default function AccountSettingsPage() {
  const { signOut } = useClerk();
  const [user, setUser] = useState<User | null>(null);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([authApi.me(), organizationsApi.list()])
      .then(([u, o]) => {
        setUser(u);
        setOrgs(o);
      })
      .catch(() => setError('Your account could not load. Refresh the page to try again.'));
  }, []);

  const [account, setAccount] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: '', language: 'en', timeZone: 'UTC', taskAssigned: true, comments: true, digest: false });
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [dangerError, setDangerError] = useState<string | null>(null);

  useEffect(() => {
    accountApi.get().then((a) => {
      setAccount(a);
      setForm({
        name: a.name,
        language: a.prefs.language ?? 'en',
        timeZone: a.prefs.timeZone ?? 'UTC',
        taskAssigned: a.prefs.notifications?.taskAssigned ?? true,
        comments: a.prefs.notifications?.comments ?? true,
        digest: a.prefs.notifications?.digest ?? false,
      });
    }).catch(() => {});
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await accountApi.update({ name: form.name, language: form.language, timeZone: form.timeZone, notifications: { taskAssigned: form.taskAssigned, comments: form.comments, digest: form.digest } });
      setNotice('Settings saved.');
    } catch (err) { setNotice(errorMessage(err)); }
  };

  // Typed confirmation (the account email) replaces a password prompt: Clerk owns credentials.
  const danger = async (kind: 'deactivate' | 'delete') => {
    setDangerError(null);
    try {
      if (kind === 'deactivate') await accountApi.deactivate(confirm);
      else await accountApi.remove(confirm);
      await signOut({ redirectUrl: '/login' });
    } catch (err) { setDangerError(errorMessage(err)); }
  };

  const handleLogout = async () => {
    // The cookie is httpOnly; if the request fails the session stays, so only leave on success.
    try {
      await authApi.logout();
      await signOut({ redirectUrl: '/login' });
    } catch {
      window.alert('Could not sign out. Check your connection and try again.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Account settings</h1>
          <p className="text-sm text-slate-500 mt-1">Your account and organizations. Members and roles are set in each organization&apos;s settings.</p>
        </div>

        <AccountNav current="/settings" />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {!user && !error && <p className="text-sm text-slate-500">Loading your account…</p>}

        {user && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><UserCircle className="w-5 h-5 text-slate-500" />Account</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
              <div><dt className="text-slate-500">Name</dt><dd className="font-medium text-slate-900">{user.name}</dd></div>
              <div><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-900">{user.email}</dd></div>
            </dl>
          </section>
        )}

        {user && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Building2 className="w-5 h-5 text-slate-500" />Organizations</h2>
            {orgs.length === 0 ? (
              <p className="text-sm text-slate-500">You are not in any organization yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {orgs.map((o) => (
                  <li key={o.id} className="flex items-center justify-between py-2 gap-4">
                    <span className="text-slate-900">{o.name}</span>
                    <span className="flex items-center gap-4">
                      <span className="text-slate-500">{readableRole(o.role)}</span>
                      <Link href={`/organizations/${o.id}/settings`} className="text-indigo-600 hover:underline">Organization settings</Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {account && (
          <form onSubmit={save} className={card}>
            <h2 className="font-semibold text-slate-900">Preferences</h2>
            <div><label className={label} htmlFor="st-name">Display name</label><input id="st-name" required className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={label} htmlFor="st-lang">Language</label>
                <select id="st-lang" className={input} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}><option value="en">English</option><option value="es">Spanish</option><option value="fr">French</option><option value="de">German</option></select></div>
              <div><label className={label} htmlFor="st-tz">Time zone</label><input id="st-tz" className={input} value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })} /></div>
            </div>
            {([['taskAssigned', 'Email me when a task is assigned to me'], ['comments', 'Email me about comments on my tasks'], ['digest', 'Weekly summary']] as const).map(([k, text]) => (
              <label key={k} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} /> {text}</label>
            ))}
            <div className="flex items-center gap-3"><button className={primaryBtn}>Save settings</button>{notice && <span role="status" className="text-sm text-slate-600">{notice}</span>}</div>
            <p className="text-xs text-slate-500">Email, password, two-factor and connected accounts are managed in your <Link href="/account" className="text-indigo-600 hover:underline">account profile</Link>.</p>
          </form>
        )}

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <a href="/guide" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-300 transition">
            <BookOpen className="w-5 h-5 text-slate-500" />
            <h3 className="font-semibold text-slate-900 mt-3">Help and support</h3>
            <p className="text-sm text-slate-500 mt-1">Read the docs, report a bug or contact the team.</p>
          </a>
          <Link href="/docs" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-300 transition">
            <Code2 className="w-5 h-5 text-slate-500" />
            <h3 className="font-semibold text-slate-900 mt-3">API reference</h3>
            <p className="text-sm text-slate-500 mt-1">Every endpoint, from the OpenAPI file.</p>
          </Link>
          <button type="button" onClick={handleLogout} className="text-left bg-white rounded-2xl border border-slate-200 p-5 hover:border-rose-300 transition">
            <LogOut className="w-5 h-5 text-rose-500" />
            <h3 className="font-semibold text-slate-900 mt-3">Sign out</h3>
            <p className="text-sm text-slate-500 mt-1">End this session on this device.</p>
          </button>
        </section>

        {account && (
          <section className="bg-white rounded-2xl border border-rose-200 p-6 space-y-3" aria-label="Danger zone">
            <h2 className="font-semibold text-rose-700">Danger zone</h2>
            <p className="text-sm text-slate-600">Type your account email (<strong>{account.email}</strong>) to confirm. Deactivating keeps your data, pauses API keys and signs you out; signing in again offers reactivation. Deleting is permanent: it removes your personal data and any organization where you are the only member, and deletes your sign-in identity.</p>
            <input aria-label="Type your email to confirm" className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={account.email} autoComplete="off" />
            {dangerError && <p role="alert" className="text-sm text-rose-600">{dangerError}</p>}
            <div className="flex gap-2">
              <button type="button" className={ghostBtn} disabled={!confirm} onClick={() => danger('deactivate')}>Deactivate account</button>
              <button type="button" className={dangerBtn} disabled={!confirm} onClick={() => danger('delete')}>Delete account permanently</button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
