'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { AccountNav } from '@/components/AccountNav';
import { ErrorAlert } from '@/components/ErrorAlert';
import { errorMessage } from '@/lib/api/client';
import { supportApi, type SupportMessage, type SupportThread } from '@/lib/api/account';
import { card, input, label, primaryBtn, ghostBtn } from '@/components/ui';

export default function InboxPage() {
  const [threads, setThreads] = useState<SupportThread[]>([]);
  const [open, setOpen] = useState<{ thread: SupportThread; messages: SupportMessage[] } | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => supportApi.list().then(setThreads).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { refresh(); }, [refresh]);
  const run = async (fn: () => Promise<{ thread: SupportThread; messages: SupportMessage[] } | void>) => {
    setError(null);
    try { const r = await fn(); if (r) setOpen(r); await refresh(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Inbox</h1>
        <AccountNav current="/inbox" />
        {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
        <div className="grid md:grid-cols-5 gap-4">
          <section className={`${card} md:col-span-2`}>
            <h2 className="font-semibold text-slate-900">Your conversations</h2>
            {threads.length === 0 && <p className="text-sm text-slate-500">No conversations yet.</p>}
            <ul className="divide-y divide-slate-100">
              {threads.map((t) => (
                <li key={t.id}><button onClick={() => run(() => supportApi.get(t.id))} className="w-full text-left py-2 text-sm hover:bg-slate-50 rounded px-1">
                  <span className="font-medium text-slate-900">{t.subject}</span> <span className={`text-[10px] ml-1 ${t.status === 'open' ? 'text-emerald-600' : 'text-slate-400'}`}>{t.status}</span>
                </button></li>
              ))}
            </ul>
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await supportApi.create({ subject, body }); setSubject(''); setBody(''); return r; }); }} className="space-y-2 pt-3 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">New message</h3>
              <label className={label} htmlFor="ib-subject">Subject</label>
              <input id="ib-subject" required className={input} value={subject} onChange={(e) => setSubject(e.target.value)} />
              <label className={label} htmlFor="ib-body">Message</label>
              <textarea id="ib-body" required rows={3} className={input} value={body} onChange={(e) => setBody(e.target.value)} />
              <button className={primaryBtn}>Send</button>
            </form>
          </section>
          <section className={`${card} md:col-span-3`}>
            {!open ? <p className="text-sm text-slate-500">Select a conversation to read it.</p> : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold text-slate-900">{open.thread.subject}</h2>
                  <button className={ghostBtn} onClick={() => run(() => supportApi.setStatus(open.thread.id, open.thread.status === 'open' ? 'closed' : 'open'))}>{open.thread.status === 'open' ? 'Close' : 'Reopen'}</button>
                </div>
                <ul className="space-y-2">
                  {open.messages.map((m) => (
                    <li key={m.id} className={`text-sm rounded-lg px-3 py-2 ${m.author === 'user' ? 'bg-indigo-50 text-slate-900' : 'bg-slate-100 text-slate-700'}`}>
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400">{m.author === 'user' ? 'You' : 'Support'}</span>{m.body}
                    </li>
                  ))}
                </ul>
                {open.thread.status === 'open' && (
                  <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await supportApi.reply(open.thread.id, reply); setReply(''); return r; }); }} className="flex gap-2">
                    <input aria-label="Reply" required className={input} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" />
                    <button className={primaryBtn}>Reply</button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
