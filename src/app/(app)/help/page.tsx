'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { AccountNav } from '@/components/AccountNav';
import { card, input } from '@/components/ui';

const ARTICLES = [
  { title: 'Create your first project', body: 'Open Templates, pick a board and choose Use template. A project always starts with columns you can rename later.' },
  { title: 'Invite teammates', body: 'Open the organization settings from the gear icon and send an invitation by email. Invitations count against your plan seats until accepted.' },
  { title: 'Roles and permissions', body: 'Owners manage billing and members, admins manage projects, members work on cards, viewers and guests read only what they are given.' },
  { title: 'Plan limits', body: 'Plans limit boards, member seats, cards and API requests per day. Billing shows your usage and lets you change plan.' },
  { title: 'API keys', body: 'Create a key under Security and send it as a Bearer token. You need a verified email first.' },
  { title: 'Change password or turn on two-factor', body: 'These live in your account profile, managed by Clerk. Open Security and choose Open account and security profile.' },
  { title: 'Deactivate or delete your account', body: 'Settings has a danger zone. Deactivating keeps your data and can be undone by signing in. Deleting is permanent.' },
];

export default function HelpPage() {
  const [q, setQ] = useState('');
  const shown = ARTICLES.filter((a) => `${a.title} ${a.body}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Help and support</h1>
        <AccountNav current="/help" />
        <input aria-label="Search help" placeholder="Search help articles" className={input} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="space-y-3">
          {shown.map((a) => (
            <details key={a.title} className={card}><summary className="font-semibold text-slate-900 cursor-pointer">{a.title}</summary><p className="text-sm text-slate-600 mt-2">{a.body}</p></details>
          ))}
          {shown.length === 0 && <p className="text-sm text-slate-500">No articles match. Send us a message instead.</p>}
        </div>
        <section className={card}>
          <h2 className="font-semibold text-slate-900">Still stuck?</h2>
          <p className="text-sm text-slate-500">Start a support conversation from your inbox. Full documentation is in the <a href="/guide" className="text-indigo-600 hover:underline">guide</a> and the <Link href="/docs" className="text-indigo-600 hover:underline">API reference</Link>.</p>
          <Link href="/inbox" className="inline-block px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold">Contact support</Link>
        </section>
      </main>
    </div>
  );
}
