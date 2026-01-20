'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { organizationsApi } from '@/lib/api/endpoints';
import type { Organization } from '@/lib/api/types';

/** The organization a page works on: ?org= when it is one of mine, otherwise the first. */
export function useActiveOrg(path: string) {
  const router = useRouter();
  const param = useSearchParams().get('org');
  const [orgs, setOrgs] = useState<Organization[] | null>(null);
  useEffect(() => {
    organizationsApi.list().then(setOrgs).catch(() => setOrgs([]));
  }, []);
  const org = orgs?.find((o) => o.id === param) ?? orgs?.[0] ?? null;
  return { orgs, org, setOrg: (id: string) => router.push(`${path}?org=${id}`) };
}
