'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { ErrorAlert } from '@/components/ErrorAlert';
import { errorMessage } from '@/lib/api/client';
import { accountApi, templatesApi, type BoardTemplateInfo, type Checklist } from '@/lib/api/account';
import { card, input, label, primaryBtn, ghostBtn } from '@/components/ui';

const TITLES = ['Profile', 'Preferences', 'Your first board', 'Launch checklist'];
const TIME_ZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'];

export function OnboardingWizard({ step }: { step: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [company, setCompany] = useState('');
  const [useCase, setUseCase] = useState('software');
  const [timeZone, setTimeZone] = useState('UTC');
  const [language, setLanguage] = useState('en');
  const [notifs, setNotifs] = useState({ taskAssigned: true, comments: true, digest: false });
  const [orgName, setOrgName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [templateId, setTemplateId] = useState('blank');
  const [templates, setTemplates] = useState<BoardTemplateInfo[]>([]);
  const [checklist, setChecklist] = useState<Checklist | null>(null);

  useEffect(() => {
    accountApi.onboarding().then((o) => {
      setName(o.name);
      setRoleTitle(o.prefs.roleTitle ?? '');
      setCompany(o.prefs.company ?? '');
      if (o.prefs.useCase) setUseCase(o.prefs.useCase);
      setTimeZone(o.prefs.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC');
      if (o.prefs.language) setLanguage(o.prefs.language);
      if (o.prefs.notifications) setNotifs({ taskAssigned: true, comments: true, digest: false, ...o.prefs.notifications });
      setOrgName(o.organizations[0]?.name ?? o.prefs.company ?? '');
    }).catch((e) => setError(errorMessage(e)));
    if (step === 3) templatesApi.list().then(setTemplates).catch(() => {});
    if (step === 4) accountApi.checklist().then(setChecklist).catch(() => {});
  }, [step]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (step === 1) await accountApi.saveStep({ step: 1, name, roleTitle, company: company || undefined });
      if (step === 2) await accountApi.saveStep({ step: 2, useCase, timeZone, language, notifications: notifs });
      if (step === 3) await accountApi.saveStep({ step: 3, organizationName: orgName, projectName, templateId });
      if (step === 4) {
        await accountApi.finishOnboarding();
        window.location.assign('/dashboard');
        return;
      }
      router.push(`/onboarding/${step + 1}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="max-w-xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-2.5">
        <BrandLogo className="w-8 h-8 rounded-lg" />
        <span className="font-bold text-lg text-slate-900">Fellow</span>
      </div>
      <ol className="flex items-center gap-2 text-xs" aria-label="Onboarding progress">
        {TITLES.map((t, i) => (
          <li key={t} aria-current={i + 1 === step ? 'step' : undefined} className={`flex items-center gap-1.5 ${i + 1 === step ? 'text-indigo-700 font-semibold' : i + 1 < step ? 'text-slate-700' : 'text-slate-400'}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center border ${i + 1 < step ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-current'}`}>
              {i + 1 < step ? <Check className="w-3 h-3" /> : i + 1}
            </span>
            <span className="hidden sm:inline">{t}</span>
          </li>
        ))}
      </ol>
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={submit} className={card}>
        <h1 className="text-xl font-black tracking-tight text-slate-900">Step {step} of 4: {TITLES[step - 1]}</h1>

        {step === 1 && (
          <>
            <div><label className={label} htmlFor="ob-name">Your name</label><input id="ob-name" required className={input} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className={label} htmlFor="ob-role">Role</label><input id="ob-role" required placeholder="e.g. Engineering manager" className={input} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} /></div>
            <div><label className={label} htmlFor="ob-company">Company (optional)</label><input id="ob-company" className={input} value={company} onChange={(e) => setCompany(e.target.value)} /></div>
          </>
        )}

        {step === 2 && (
          <>
            <div><label className={label} htmlFor="ob-use">What will your team use Fellow for?</label>
              <select id="ob-use" className={input} value={useCase} onChange={(e) => setUseCase(e.target.value)}>
                <option value="software">Software delivery</option><option value="marketing">Marketing and content</option><option value="operations">Operations</option><option value="other">Something else</option>
              </select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={label} htmlFor="ob-tz">Time zone</label>
                <select id="ob-tz" className={input} value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
                  {[...new Set([timeZone, ...TIME_ZONES])].map((z) => <option key={z}>{z}</option>)}
                </select></div>
              <div><label className={label} htmlFor="ob-lang">Language</label>
                <select id="ob-lang" className={input} value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="en">English</option><option value="es">Spanish</option><option value="fr">French</option><option value="de">German</option>
                </select></div>
            </div>
            <fieldset className="space-y-2"><legend className={label}>Email me when</legend>
              {([['taskAssigned', 'A task is assigned to me'], ['comments', 'Someone comments on my tasks'], ['digest', 'Weekly summary']] as const).map(([k, text]) => (
                <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={notifs[k]} onChange={(e) => setNotifs({ ...notifs, [k]: e.target.checked })} /> {text}
                </label>
              ))}
            </fieldset>
          </>
        )}

        {step === 3 && (
          <>
            <div><label className={label} htmlFor="ob-org">Organization name</label><input id="ob-org" required className={input} value={orgName} onChange={(e) => setOrgName(e.target.value)} /></div>
            <div><label className={label} htmlFor="ob-proj">First project name</label><input id="ob-proj" required placeholder="e.g. Website relaunch" className={input} value={projectName} onChange={(e) => setProjectName(e.target.value)} /></div>
            <div><label className={label} htmlFor="ob-tpl">Board template</label>
              <select id="ob-tpl" className={input} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {(templates.length ? templates : [{ id: 'blank', name: 'Blank board' } as BoardTemplateInfo]).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></div>
          </>
        )}

        {step === 4 && (
          <ul className="divide-y divide-slate-100 text-sm" aria-label="Launch checklist">
            {(checklist?.items ?? []).map((i) => (
              <li key={i.id} className="flex items-center justify-between py-2.5">
                <span className="flex items-center gap-2">
                  <span className={`w-5 h-5 rounded-full border flex items-center justify-center ${i.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300'}`}>{i.done && <Check className="w-3 h-3" />}</span>
                  <span className={i.done ? 'text-slate-500 line-through' : 'text-slate-900'}>{i.label}</span>
                </span>
              </li>
            ))}
            {!checklist && <li className="py-2 text-slate-400">Loading...</li>}
          </ul>
        )}

        <div className="flex justify-between pt-2">
          {step > 1 ? <Link href={`/onboarding/${step - 1}`} className={ghostBtn}>Back</Link> : <span />}
          <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving...' : step === 4 ? 'Finish onboarding' : 'Continue'}</button>
        </div>
        {step === 4 && <p className="text-xs text-slate-500">You can finish the remaining items from the dashboard checklist.</p>}
      </form>
    </main>
  );
}
