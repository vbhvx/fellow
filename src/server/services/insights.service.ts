import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { organizationMemberships, organizationUsageCounters, taskComments, tasks, workflowStatuses } from '@/db/schema';
import { NotFoundError } from '@/server/errors/app-error';
import { UsageService } from '@/server/usage/usage.service';

export const INSIGHT_RANGES = [7, 14, 30, 90] as const;

export class InsightsService {
  /** Analytics for one organization. Every query is scoped by organization_id after a membership check. */
  static async get(userId: string, organizationId: string, days: number) {
    const [mem] = await db
      .select({ id: organizationMemberships.id })
      .from(organizationMemberships)
      .where(and(eq(organizationMemberships.organizationId, organizationId), eq(organizationMemberships.userId, userId)))
      .limit(1);
    if (!mem) throw new NotFoundError('Organization not found or access denied');
    await UsageService.meterApiRequest(organizationId);

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const live = and(eq(tasks.organizationId, organizationId), isNull(tasks.deletedAt));

    const byStatus = await db
      .select({ category: workflowStatuses.category, n: sql<number>`count(*)::int` })
      .from(tasks)
      .innerJoin(workflowStatuses, eq(workflowStatuses.id, tasks.statusId))
      .where(live)
      .groupBy(workflowStatuses.category);

    const byPriority = await db
      .select({ priority: tasks.priority, n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(live)
      .groupBy(tasks.priority);

    const created = await db
      .select({ day: sql<string>`to_char(date_trunc('day', ${tasks.createdAt}), 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(live, gte(tasks.createdAt, since)))
      .groupBy(sql`1`)
      .orderBy(sql`1`);

    const completed = await db
      .select({ day: sql<string>`to_char(date_trunc('day', ${tasks.completedAt}), 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(live, gte(tasks.completedAt, since)))
      .groupBy(sql`1`)
      .orderBy(sql`1`);

    const [overdue] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(live, isNull(tasks.completedAt), sql`${tasks.dueAt} < now()`));

    const [comments] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(taskComments)
      .where(and(eq(taskComments.organizationId, organizationId), isNull(taskComments.deletedAt), gte(taskComments.createdAt, since)));

    const apiRequests = await db
      .select({ day: sql<string>`to_char(${organizationUsageCounters.periodStart}, 'YYYY-MM-DD')`, n: organizationUsageCounters.count })
      .from(organizationUsageCounters)
      .where(
        and(
          eq(organizationUsageCounters.organizationId, organizationId),
          eq(organizationUsageCounters.metric, 'apiRequests'),
          gte(organizationUsageCounters.periodStart, since)
        )
      )
      .orderBy(organizationUsageCounters.periodStart);

    return {
      days,
      byStatus,
      byPriority,
      created,
      completed,
      overdue: overdue?.n ?? 0,
      comments: comments?.n ?? 0,
      apiRequests,
    };
  }
}
