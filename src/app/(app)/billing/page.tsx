'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { AccountNav } from '@/components/AccountNav';
import { ErrorAlert } from '@/components/ErrorAlert';
import { errorMessage } from '@/lib/api/client';
import { billingApi, type Billing } from '@/lib/api/account';
import { useActiveOrg } from '@/lib/use-active-org';
import { card, input, label, primaryBtn, ghostBtn } from '@/components/ui';

export default function BillingPage() {
  return <Suspense fallback={null}><BillingView /></Suspense>;
}

const money = (c: number) => (c === 0 ? 'Free' : `$${(c / 100).toFixed(2)}/mo`);
const limit = (n: number | null | undefined) => (n == null ? 'Unlimited' : n.toLocaleString());

function BillingView() {
  const { orgs, org, setOrg } = useActiveOrg('/billing');
  const [billing, setBilling] = useState<Billing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [number, setNumber] = useState('');
  const [exp, setExp] = useState('');

  const load = useCallback(async () => {
    if (!org) return;
    try { setError(null); setBilling(await billingApi.get(org.id)); } catch (e) { setBilling(null); setError(errorMessage(e)); }
  }, [org]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    try { setError(null); await fn(); await load(); } catch (e) { setError(errorMessage(e)); }
  };
  const addCard = (e: React.FormEvent) => {
    e.preventDefault();
    const [mm, yy] = exp.split('/').map((p) => Number(p.trim()));
    act(async () => {
      await billingApi.addCard({ number, expMonth: mm, expYear: yy < 100 ? 2000 + yy : yy });
      setNumber(''); setExp('');
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar currentOrgId={org?.id} />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Billing</h1>
        <AccountNav current="/billing" />
        <p className="text-xs text-slate-500">Billing is simulated: no payment provider is connected and no money moves. Use any valid test card number such as 4242 4242 4242 4242.</p>
        {orgs && orgs.length > 1 && (
          <select aria-label="Organization" className={`${input} w-auto`} value={org?.id} onChange={(e) => setOrg(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        )}
        {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
        {!billing && !error && <p className="text-sm text-slate-500">Loading billing...</p>}
        {billing && org && (
          <>
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Current plan: <span className="capitalize">{billing.plan}</span></h2>
              <p className="text-sm text-slate-500">
                {billing.subscription.status === 'trialing' && 'Simulated trial. '}
                {billing.subscription.cancelAtPeriodEnd
                  ? `Ends on ${new Date(billing.subscription.currentPeriodEnd!).toLocaleDateString()}, then moves to Free.`
                  : billing.subscription.currentPeriodEnd ? `Renews on ${new Date(billing.subscription.currentPeriodEnd).toLocaleDateString()}.` : 'No renewal date: the Free plan does not renew.'}
              </p>
              <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {(['boards', 'members', 'cards', 'apiRequests'] as const).map((m) => {
                  const u = billing.usage.metrics[m];
                  return <li key={m} className="bg-slate-50 rounded-lg p-3"><span className="block text-slate-500">{m === 'apiRequests' ? 'API requests today' : m}</span><span className="font-bold text-slate-900">{u.used.toLocaleString()} / {limit(u.limit)}</span></li>;
                })}
              </ul>
              {billing.subscription.cancelAtPeriodEnd && billing.plan !== 'free' && <button className={ghostBtn} onClick={() => act(() => billingApi.resume(org.id))}>Resume subscription</button>}
              {!billing.subscription.cancelAtPeriodEnd && billing.plan !== 'free' && <button className={ghostBtn} onClick={() => act(() => billingApi.cancel(org.id))}>Cancel at period end</button>}
            </section>

            <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Plans">
              {billing.plans.map((p) => (
                <div key={p.id} className={`bg-white rounded-2xl border p-5 space-y-2 ${p.id === billing.plan ? 'border-indigo-400' : 'border-slate-200'}`}>
                  <h3 className="font-bold text-slate-900">{p.name}</h3>
                  <p className="text-lg font-black text-slate-900">{money(p.priceCents)}</p>
                  <ul className="text-xs text-slate-500 space-y-0.5">
                    <li>Boards: {limit(p.limits.boards)}</li><li>Member seats: {limit(p.limits.members)}</li><li>Cards: {limit(p.limits.cards)}</li><li>API requests per day: {limit(p.limits.apiRequests)}</li>
                  </ul>
                  {p.id === billing.plan ? <span className="text-xs font-semibold text-indigo-600">Current plan</span> : (
                    <button className={primaryBtn} onClick={() => act(() => billingApi.changePlan(org.id, p.id))}>{p.id === 'free' ? 'Downgrade' : 'Choose plan'}</button>
                  )}
                </div>
              ))}
            </section>

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Payment cards</h2>
              {billing.paymentMethods.length === 0 && <p className="text-sm text-slate-500">No cards yet. Add one to choose a paid plan.</p>}
              <ul className="divide-y divide-slate-100 text-sm">
                {billing.paymentMethods.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2"><span className="capitalize">{c.brand} ending {c.last4} <span className="text-slate-400">exp {c.expMonth}/{c.expYear}</span>{c.isDefault && <span className="ml-2 text-[10px] text-emerald-600">default</span>}</span>
                    <button className="text-xs text-rose-600 hover:underline" onClick={() => act(() => billingApi.removeCard(c.id))}>Remove</button></li>
                ))}
              </ul>
              <form onSubmit={addCard} className="grid sm:grid-cols-3 gap-2 items-end">
                <div className="sm:col-span-2"><label className={label} htmlFor="card-no">Card number</label><input id="card-no" required inputMode="numeric" autoComplete="off" className={input} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="4242 4242 4242 4242" /></div>
                <div><label className={label} htmlFor="card-exp">Expiry (MM/YY)</label><input id="card-exp" required className={input} value={exp} onChange={(e) => setExp(e.target.value)} placeholder="12/30" /></div>
                <button className={primaryBtn}>Add card</button>
              </form>
            </section>

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Invoices</h2>
              {billing.invoices.length === 0 ? <p className="text-sm text-slate-500">No invoices yet.</p> : (
                <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th>Number</th><th>Date</th><th>Plan</th><th className="text-right">Amount</th></tr></thead>
                  <tbody>{billing.invoices.map((i) => <tr key={i.id} className="border-t border-slate-100"><td className="py-1.5 font-mono text-xs">{i.number}</td><td>{new Date(i.createdAt).toLocaleDateString()}</td><td className="capitalize">{i.plan}</td><td className="text-right">${(i.amountCents / 100).toFixed(2)} <span className="text-xs text-slate-400">{i.status}</span></td></tr>)}</tbody></table>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
