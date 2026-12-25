/**
 * Enclave plans. Quotas live in code so a deploy can change them without a data migration; the
 * organization row stores only which plan it is on plus any per-organization overrides.
 *
 * `null` means unlimited.
 */
export const USAGE_METRICS = ['boards', 'members', 'cards', 'apiRequests'] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

/** Counted from live rows at write time. apiRequests is metered per period instead. */
export type CountedMetric = Exclude<UsageMetric, 'apiRequests'>;

export const PLAN_IDS = ['free', 'pro', 'enterprise'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = Record<UsageMetric, number | null>;

export const PLANS: Record<PlanId, { name: string; limits: PlanLimits }> = {
  free: { name: 'Free', limits: { boards: 10, members: 10, cards: 500, apiRequests: 5_000 } },
  pro: { name: 'Pro', limits: { boards: 100, members: 100, cards: 25_000, apiRequests: 250_000 } },
  enterprise: { name: 'Enterprise', limits: { boards: null, members: null, cards: null, apiRequests: null } },
};

/** API requests are counted per UTC day. */
export const API_REQUEST_PERIOD = 'day' as const;

export const METRIC_LABELS: Record<UsageMetric, string> = {
  boards: 'boards',
  members: 'member seats',
  cards: 'cards',
  apiRequests: 'API requests today',
};

export function isPlanId(value: string): value is PlanId {
  return (PLAN_IDS as readonly string[]).includes(value);
}

/** Effective limits: the plan's quotas with the organization's overrides applied. Unknown plans fall back to free. */
export function resolveLimits(plan: string, overrides: Record<string, unknown> | null | undefined): PlanLimits {
  const base = PLANS[isPlanId(plan) ? plan : 'free'].limits;
  const limits = { ...base };
  for (const metric of USAGE_METRICS) {
    const value = overrides?.[metric];
    if (value === null) limits[metric] = null;
    else if (typeof value === 'number' && Number.isFinite(value) && value >= 0) limits[metric] = Math.floor(value);
  }
  return limits;
}

export function currentPeriod(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

/** Simulated monthly prices in cents. No money moves anywhere; these only drive invoices and the pricing page. */
export const PLAN_PRICES_CENTS: Record<PlanId, number> = { free: 0, pro: 1900, enterprise: 7900 };
export const PLAN_TAGLINES: Record<PlanId, string> = {
  free: 'For small teams getting started',
  pro: 'For growing teams with many boards',
  enterprise: 'No limits on boards, seats, cards or API calls',
};
