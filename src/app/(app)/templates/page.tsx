'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { ErrorAlert } from '@/components/ErrorAlert';
import { Modal, ModalActions } from '@/components/Modal';
import { errorMessage } from '@/lib/api/client';
import { templatesApi, type BoardTemplateInfo } from '@/lib/api/account';
import { useActiveOrg } from '@/lib/use-active-org';
import { input, label } from '@/components/ui';

export default function TemplatesPage() {
  return <Suspense fallback={null}><Templates /></Suspense>;
}

function Templates() {
  const router = useRouter();
  const { org } = useActiveOrg('/templates');
  const [templates, setTemplates] = useState<BoardTemplateInfo[]>([]);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<BoardTemplateInfo | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { templatesApi.list().then(setTemplates).catch((e) => setError(errorMessage(e))); }, []);
  const shown = templates.filter((t) => `${t.name} ${t.description} ${t.category}`.toLowerCase().includes(query.toLowerCase()));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen || !org) return;
    setBusy(true);
    try {
      const project = await templatesApi.use(chosen.id, org.id, name.trim());
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setChosen(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar currentOrgId={org?.id} />
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">Templates</h1>
          <p className="text-sm text-slate-500 mt-1">Start a project from a ready-made board{org ? ` in ${org.name}` : ''}.</p>
        </div>
        {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}
        <input aria-label="Search templates" placeholder="Search templates" className={input} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shown.map((t) => (
            <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600">{t.category}</span>
              <h2 className="font-bold text-slate-900">{t.name}</h2>
              <p className="text-sm text-slate-500">{t.description}</p>
              <p className="text-xs text-slate-400">{t.statuses.map((s) => s.name).join(' / ')}</p>
              <button disabled={!org} onClick={() => { setChosen(t); setName(t.id === 'blank' ? '' : t.name); }} className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold">Use template</button>
            </div>
          ))}
          {shown.length === 0 && <p className="text-sm text-slate-400">No templates match your search.</p>}
        </div>
      </main>
      {chosen && (
        <Modal title={`Use ${chosen.name}`} onClose={() => setChosen(null)}>
          <form onSubmit={create} className="space-y-4">
            <div><label className={label} htmlFor="tpl-name">Project name</label><input id="tpl-name" required autoFocus className={input} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <ModalActions onCancel={() => setChosen(null)} submitLabel={busy ? 'Creating...' : 'Create project'} submitting={busy} />
          </form>
        </Modal>
      )}
    </div>
  );
}
