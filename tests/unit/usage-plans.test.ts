import { describe, it, expect } from 'vitest';
import { PLANS, currentPeriod, resolveLimits } from '@/server/usage/plans';

describe('Enclave plan limits', () => {
  it('uses the plan quotas when there are no overrides', () => {
    expect(resolveLimits('pro', {})).toEqual(PLANS.pro.limits);
    expect(resolveLimits('enterprise', {})).toEqual({ boards: null, members: null, cards: null, apiRequests: null });
  });

  it('falls back to free for an unknown plan', () => {
    expect(resolveLimits('platinum', null)).toEqual(PLANS.free.limits);
  });

  it('applies numeric and unlimited overrides and ignores junk', () => {
    const limits = resolveLimits('free', { cards: 2, apiRequests: null, boards: -1, members: 'lots', other: 9 });
    expect(limits).toEqual({ ...PLANS.free.limits, cards: 2, apiRequests: null });
  });

  it('counts API requests per UTC day', () => {
    const { start, end } = currentPeriod(new Date('2026-03-04T23:59:59.999Z'));
    expect(start.toISOString()).toBe('2026-03-04T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-05T00:00:00.000Z');
  });
});
