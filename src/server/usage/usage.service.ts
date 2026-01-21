import { db, pool, Database, Transaction } from '@/db/client';
import {
  organizations,
  organizationInvitations,
  organizationMemberships,
  projects,
  tasks,
} from '@/db/schema';
import { NotFoundError, QuotaExceededError, UsageLimitExceededError } from '@/server/errors/app-error';
import { currentRequestContext } from '@/server/http/request-context';
import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import {
  CountedMetric,
  METRIC_LABELS,
  PLANS,
  PlanId,
  PlanLimits,
  UsageMetric,
  isPlanId,
  currentPeriod,
  resolveLimits,
} from './plans';

type Executor = Database | Transaction;

export interface OrganizationPlan {
  plan: PlanId;
  limits: PlanLimits;
}

export interface MetricUsage {
  used: number;
  /** null = unlimited */
  limit: number | null;
}

export interface UsageSummary {
  organizationId: string;
  plan: { id: PlanId; name: string };
  period: { start: string; end: string };
  metrics: {
    boards: MetricUsage;
    members: MetricUsage & { pendingInvitations: number };
    cards: MetricUsage;
    apiRequests: MetricUsage & { resetsAt: string };
  };
}

export class UsageService {
  /**
   * Plan, limits and current usage for an organization. Any member may read it (the same audience
   * that can see the member list); non-members get the usual 404.
   */
  static async getUsageSummary(userId: string, organizationId: string): Promise<UsageSummary> {
    const [membership] = await db
      .select({ role: organizationMemberships.role })
      .from(organizationMemberships)
      .where(and(eq(organizationMemberships.organizationId, organizationId), eq(organizationMemberships.userId, userId)))
      .limit(1);
    if (!membership) throw new NotFoundError('Organization not found or you do not have access');

    const { plan, limits } = await this.getOrganizationPlan(organizationId);
    const { start, end } = currentPeriod();
    const [boards, members, pendingInvitations, cards, apiRequests] = await Promise.all([
      this.countUsage(organizationId, 'boards'),
      this.countUsage(organizationId, 'members'),
      this.countPendingInvitations(organizationId),
      this.countUsage(organizationId, 'cards'),
      this.apiRequestsThisPeriod(organizationId),
    ]);

    return {
      organizationId,
      plan: { id: plan, name: PLANS[plan].name },
      period: { start: start.toISOString(), end: end.toISOString() },
      metrics: {
        boards: { used: boards, limit: limits.boards },
        members: { used: members, limit: limits.members, pendingInvitations },
        cards: { used: cards, limit: limits.cards },
        apiRequests: { used: apiRequests, limit: limits.apiRequests, resetsAt: end.toISOString() },
      },
    };
  }

  static async getOrganizationPlan(organizationId: string, exec: Executor = db): Promise<OrganizationPlan> {
    const [org] = await exec
      .select({ plan: organizations.plan, limitOverrides: organizations.limitOverrides })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    if (!org) throw new NotFoundError('Organization not found');
    return { plan: isPlanId(org.plan) ? org.plan : 'free', limits: resolveLimits(org.plan, org.limitOverrides) };
  }

  /**
   * Moves an organization to a plan and/or replaces its overrides. Internal: there is deliberately no
   * HTTP route for this, since plan changes belong to billing, not to org admins. Used by ops scripts,
   * the seed and tests.
   */
  static async setOrganizationPlan(
    organizationId: string,
    plan: PlanId,
    limitOverrides: Partial<Record<UsageMetric, number | null>> = {}
  ): Promise<void> {
    const updated = await db
      .update(organizations)
      .set({ plan, limitOverrides, updatedAt: new Date() })
      .where(eq(organizations.id, organizationId))
      .returning({ id: organizations.id });
    if (updated.length === 0) throw new NotFoundError('Organization not found');
  }

  /** Live usage of a counted metric: non-archived boards, memberships, non-deleted cards. */
  static async countUsage(organizationId: string, metric: CountedMetric, exec: Executor = db): Promise<number> {
    const [row] =
      metric === 'boards'
        ? await exec
            .select({ n: count() })
            .from(projects)
            .where(and(eq(projects.organizationId, organizationId), isNull(projects.archivedAt)))
        : metric === 'members'
          ? await exec
              .select({ n: count() })
              .from(organizationMemberships)
              .where(eq(organizationMemberships.organizationId, organizationId))
          : await exec
              .select({ n: count() })
              .from(tasks)
              .where(and(eq(tasks.organizationId, organizationId), isNull(tasks.deletedAt)));
    return Number(row?.n ?? 0);
  }

  /** Invitations that still hold a seat: not accepted, not revoked, not expired. */
  static async countPendingInvitations(organizationId: string, exec: Executor = db): Promise<number> {
    const [row] = await exec
      .select({ n: count() })
      .from(organizationInvitations)
      .where(
        and(
          eq(organizationInvitations.organizationId, organizationId),
          isNull(organizationInvitations.acceptedAt),
          isNull(organizationInvitations.revokedAt),
          gt(organizationInvitations.expiresAt, new Date())
        )
      );
    return Number(row?.n ?? 0);
  }

  /**
   * Throws QuotaExceededError (402) unless `adding` more of `metric` fits the organization's plan.
   *
   * Must run inside the transaction that performs the write. A transaction-scoped advisory lock per
   * (organization, metric) serializes the count-then-insert, so concurrent creates can never overshoot
   * the limit; it is released on commit or rollback. Other organizations, and other metrics of the
   * same organization, are not blocked.
   */
  static async assertWithinQuota(
    tx: Transaction,
    organizationId: string,
    metric: CountedMetric,
    options: { adding?: number; includePendingInvitations?: boolean } = {}
  ): Promise<void> {
    const adding = options.adding ?? 1;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${organizationId}), hashtext(${`quota:${metric}`}))`);

    const { plan, limits } = await this.getOrganizationPlan(organizationId, tx);
    const limit = limits[metric];
    if (limit === null) return;

    let used = await this.countUsage(organizationId, metric, tx);
    if (metric === 'members' && options.includePendingInvitations) {
      used += await this.countPendingInvitations(organizationId, tx);
    }

    if (used + adding > limit) {
      throw new QuotaExceededError(
        `This organization has reached its limit of ${limit} ${METRIC_LABELS[metric]} on the ${PLANS[plan].name} plan.`,
        { metric, plan, limit, used }
      );
    }
  }

  /**
   * Counts one API request against the organization's daily allowance, and throws
   * UsageLimitExceededError (429) once it is spent.
   *
   * Called by the services wherever a request resolves an organization the caller belongs to, so
   * non-members cannot burn another tenant's quota. Counted at most once per request and organization.
   * A no-op outside an HTTP request.
   */
  static async meterApiRequest(organizationId: string): Promise<void> {
    const context = currentRequestContext();
    if (!context || context.unmetered || context.meteredOrganizations.has(organizationId)) return;
    context.meteredOrganizations.add(organizationId);

    const { plan, limits } = await this.getOrganizationPlan(organizationId);
    const limit = limits.apiRequests;
    const { start, end } = currentPeriod();

    // One atomic upsert. With a limit, the counter only advances while below it, so it settles at
    // the limit and "no row returned" means the allowance is spent.
    const { rows } = await pool.query<{ count: number }>(
      `INSERT INTO organization_usage_counters AS c (organization_id, metric, period_start, count)
       VALUES ($1, 'apiRequests', $2, 1)
       ON CONFLICT (organization_id, metric, period_start) DO UPDATE SET count = c.count + 1
       WHERE $3::int IS NULL OR c.count < $3::int
       RETURNING count`,
      [organizationId, start, limit]
    );

    if (limit !== null && (rows.length === 0 || rows[0].count > limit)) {
      const retryAfterSeconds = Math.max(1, Math.ceil((end.getTime() - Date.now()) / 1000));
      throw new UsageLimitExceededError(
        `This organization has used all ${limit} API requests included in the ${PLANS[plan].name} plan for today.`,
        { metric: 'apiRequests', plan, limit, used: limit, resetsAt: end.toISOString(), retryAfterSeconds }
      );
    }
  }

  /** API requests counted for the organization in the current period. */
  static async apiRequestsThisPeriod(organizationId: string): Promise<number> {
    const { start } = currentPeriod();
    const { rows } = await pool.query<{ count: number }>(
      `SELECT count FROM organization_usage_counters WHERE organization_id = $1 AND metric = 'apiRequests' AND period_start = $2`,
      [organizationId, start]
    );
    return rows[0]?.count ?? 0;
  }

  /** Removes counters from closed periods. Called periodically by the worker. */
  static async pruneUsageCounters(olderThanDays = 90): Promise<number> {
    const { rowCount } = await pool.query(
      `DELETE FROM organization_usage_counters WHERE period_start < NOW() - make_interval(days => $1)`,
      [olderThanDays]
    );
    return rowCount ?? 0;
  }
}
