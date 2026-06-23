'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useClerk } from '@clerk/nextjs';
import { BookOpen, Building2, Code2, LogOut, UserCircle } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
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
      </main>
    </div>
  );
}
