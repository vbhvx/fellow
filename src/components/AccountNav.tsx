import Link from 'next/link';

const LINKS = [
  ['/settings', 'Settings'],
  ['/billing', 'Billing'],
  ['/security', 'Security'],
  ['/help', 'Help'],
  ['/inbox', 'Inbox'],
] as const;

export function AccountNav({ current }: { current: string }) {
  return (
    <nav aria-label="Account" className="flex flex-wrap gap-1 text-sm border-b border-slate-200 pb-3">
      {LINKS.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          className={`px-3 py-1.5 rounded-lg font-medium ${href === current ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
