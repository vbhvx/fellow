'use client';

import { Suspense, useEffect, useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { ErrorAlert } from '@/components/ErrorAlert';
import { errorMessage } from '@/lib/api/client';
import { insightsApi, type Insights } from '@/lib/api/account';
import { useActiveOrg } from '@/lib/use-active-org';
import { card, input } from '@/components/ui';

const RANGES = [7, 14, 30, 90];

export default function InsightsPage() {
  return <Suspense fallback={null}><InsightsView /></Suspense>;
}

function Bars({ rows, empty }: { rows: Array<{ label: string; n: number }>; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (rows.length === 0) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3 text-xs">
          <span className="w-24 shrink-0 text-slate-600 capitalize">{r.label}</span>
          <span className="h-2 rounded bg-indigo-500" style={{ width: `${(r.n / max) * 100}%`, minWidth: 4 }} />
          <span className="text-slate-700 font-semibold">{r.n}</span>
        </li>
      ))}
    </ul>
  );
}

function InsightsView() {
  const { orgs, org, setOrg } = useActiveOrg('/insights');
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!org) return;
    let current = true;
    setData(null);
    insightsApi.get(org.id, days).then((d) => current && setData(d)).catch((e) => current && setError(errorMessage(e)));
    return () => { current = false; };
  }, [org, days]);

  const sum = (rows: Array<{ n: number }>) => rows.reduce((a, r) => a + r.n, 0);
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar currentOrgId={org?.id} />
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-black tracking-tight text-slate-900">Insights</h1><p className="text-sm text-slate-500 mt-1">Task flow and API use for {org?.name ?? 'your organization'}.</p></div>
          <div className="flex gap-2">
            {orgs && orgs.length > 1 && (
              <select aria-label="Organization" className={`${input} w-auto`} value={org?.id} onChange={(e) => setOrg(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            )}
            <select aria-label="Range" className={`${input} w-auto`} value={days} onChange={(e) => setDays(Number(e.target.value))}>{RANGES.map((d) => <option key={d} value={d}>Last {d} days</option>)}</select>
          </div>
        </div>
        {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
        {!data && !error && <p className="text-sm text-slate-500">Loading insights...</p>}
        {data && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[['Created', sum(data.created)], ['Completed', sum(data.completed)], ['Overdue now', data.overdue], ['Comments', data.comments]].map(([t, n]) => (
                <div key={t} className="bg-white p-5 rounded-2xl border border-slate-200"><span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{t}</span><p className="text-2xl font-black text-slate-900 mt-1">{n}</p></div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className={card}><h2 className="font-semibold text-slate-900">Tasks by stage</h2><Bars rows={data.byStatus.map((r) => ({ label: r.category, n: r.n }))} empty="No tasks yet." /></section>
              <section className={card}><h2 className="font-semibold text-slate-900">Tasks by priority</h2><Bars rows={data.byPriority.map((r) => ({ label: r.priority, n: r.n }))} empty="No tasks yet." /></section>
              <section className={card}><h2 className="font-semibold text-slate-900">Created per day</h2><Bars rows={data.created.map((r) => ({ label: r.day.slice(5), n: r.n }))} empty="Nothing created in this range." /></section>
              <section className={card}><h2 className="font-semibold text-slate-900">API requests per day</h2><Bars rows={data.apiRequests.map((r) => ({ label: r.day.slice(5), n: r.n }))} empty="No API requests recorded." /></section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
