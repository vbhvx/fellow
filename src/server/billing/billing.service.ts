import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { invoices, organizationMemberships, organizations, paymentMethods, subscriptions } from '@/db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/errors/app-error';
import { PLANS, PLAN_PRICES_CENTS, PLAN_IDS, isPlanId, type PlanId } from '@/server/usage/plans';
import { UsageService } from '@/server/usage/usage.service';

/**
 * SIMULATED billing. No payment provider is involved and no money moves: cards are never stored
 * beyond brand, last four digits and expiry, and invoices are rows we write ourselves. Plan
 * changes drive the existing usage limits (organizations.plan, see usage/plans.ts).
 */

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const TRIAL_MS = 14 * 24 * 60 * 60 * 1000;

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function cardBrand(digits: string): string {
  if (digits.startsWith('4')) return 'visa';
  if (/^5[1-5]/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  return 'card';
}

async function requireOwner(userId: string, organizationId: string) {
  const [mem] = await db
    .select()
    .from(organizationMemberships)
    .where(and(eq(organizationMemberships.organizationId, organizationId), eq(organizationMemberships.userId, userId)))
    .limit(1);
  // Same answer for "not a member" and "no such organization": tenants cannot probe each other.
  if (!mem) throw new NotFoundError('Organization not found or access denied');
  if (mem.role !== 'owner') throw new ForbiddenError('Only organization owners can manage billing');
}

export class BillingService {
  /** Applies a pending cancel once the period has ended. Lazy: there is no scheduler for it. */
  private static async settle(organizationId: string) {
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1);
    if (sub && sub.cancelAtPeriodEnd && sub.currentPeriodEnd <= new Date() && sub.plan !== 'free') {
      await UsageService.setOrganizationPlan(organizationId, 'free');
      await db
        .update(subscriptions)
        .set({ plan: 'free', status: 'active', cancelAtPeriodEnd: false, updatedAt: new Date() })
        .where(eq(subscriptions.organizationId, organizationId));
    }
  }

  static async get(userId: string, organizationId: string) {
    await requireOwner(userId, organizationId);
    await this.settle(organizationId);
    const [org] = await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1);
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1);
    const cards = await db.select().from(paymentMethods).where(eq(paymentMethods.userId, userId)).orderBy(desc(paymentMethods.createdAt));
    const bills = await db
      .select()
      .from(invoices)
      .where(eq(invoices.organizationId, organizationId))
      .orderBy(desc(invoices.createdAt));
    const plan = isPlanId(org.plan) ? org.plan : 'free';
    const usage = await UsageService.getUsageSummary(userId, organizationId);
    return {
      organizationId,
      plan,
      subscription: {
        status: sub?.status ?? 'active',
        cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
        currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      },
      plans: PLAN_IDS.map((id) => ({ id, name: PLANS[id].name, priceCents: PLAN_PRICES_CENTS[id], limits: PLANS[id].limits })),
      paymentMethods: cards.map(({ userId: _u, ...c }) => c),
      invoices: bills.map(({ userId: _u, ...i }) => i),
      usage,
      simulated: true as const,
    };
  }

  private static async invoice(tx: Pick<typeof db, 'insert' | 'select'>, userId: string, organizationId: string, plan: PlanId) {
    const number = `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    await tx.insert(invoices).values({
      id: `inv_${crypto.randomUUID()}`,
      organizationId,
      userId,
      number,
      plan,
      amountCents: PLAN_PRICES_CENTS[plan],
    });
  }

  static async changePlan(userId: string, organizationId: string, plan: string) {
    if (!isPlanId(plan)) throw new BadRequestError('Unknown plan');
    await requireOwner(userId, organizationId);
    await this.settle(organizationId);
    const current = await UsageService.getOrganizationPlan(organizationId);
    if (current.plan === plan) throw new BadRequestError(`This organization is already on the ${PLANS[plan].name} plan`);

    if (plan === 'free') {
      // Downgrade to free keeps paid access until the period ends.
      const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1);
      if (!sub) {
        await UsageService.setOrganizationPlan(organizationId, 'free');
        return this.get(userId, organizationId);
      }
      return this.cancel(userId, organizationId);
    }

    const [card] = await db.select().from(paymentMethods).where(eq(paymentMethods.userId, userId)).limit(1);
    if (!card) throw new BadRequestError('Add a payment card before choosing a paid plan');

    const periodEnd = new Date(Date.now() + PERIOD_MS);
    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ plan, limitOverrides: {}, updatedAt: new Date() }).where(eq(organizations.id, organizationId));
      await tx
        .insert(subscriptions)
        .values({ organizationId, ownerId: userId, plan, status: 'active', cancelAtPeriodEnd: false, currentPeriodEnd: periodEnd })
        .onConflictDoUpdate({
          target: subscriptions.organizationId,
          set: { plan, status: 'active', cancelAtPeriodEnd: false, currentPeriodEnd: periodEnd, ownerId: userId, updatedAt: new Date() },
        });
      await this.invoice(tx, userId, organizationId, plan);
    });
    return this.get(userId, organizationId);
  }

  /** Plan picked on the pricing page: a 14 day simulated trial, no card, no invoice. */
  static async startTrial(userId: string, organizationId: string, plan: PlanId) {
    await requireOwner(userId, organizationId);
    const periodEnd = new Date(Date.now() + TRIAL_MS);
    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ plan, updatedAt: new Date() }).where(eq(organizations.id, organizationId));
      await tx
        .insert(subscriptions)
        .values({ organizationId, ownerId: userId, plan, status: 'trialing', cancelAtPeriodEnd: true, currentPeriodEnd: periodEnd })
        .onConflictDoNothing();
    });
  }

  static async cancel(userId: string, organizationId: string) {
    await requireOwner(userId, organizationId);
    const rows = await db
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: true, updatedAt: new Date() })
      .where(and(eq(subscriptions.organizationId, organizationId)))
      .returning();
    if (rows.length === 0 || rows[0].plan === 'free') throw new BadRequestError('There is no paid subscription to cancel');
    return this.get(userId, organizationId);
  }

  static async resume(userId: string, organizationId: string) {
    await requireOwner(userId, organizationId);
    await this.settle(organizationId);
    const rows = await db
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: false, status: 'active', updatedAt: new Date() })
      .where(and(eq(subscriptions.organizationId, organizationId), eq(subscriptions.cancelAtPeriodEnd, true)))
      .returning();
    if (rows.length === 0) throw new BadRequestError('There is no pending cancellation to resume');
    return this.get(userId, organizationId);
  }

  static async addCard(userId: string, input: { number: string; expMonth: number; expYear: number }) {
    const digits = input.number.replace(/[\s-]/g, '');
    if (!/^\d{13,19}$/.test(digits) || !luhnValid(digits)) throw new BadRequestError('Enter a valid card number');
    const now = new Date();
    if (input.expYear < now.getUTCFullYear() || (input.expYear === now.getUTCFullYear() && input.expMonth < now.getUTCMonth() + 1)) {
      throw new BadRequestError('This card has expired');
    }
    const existing = await db.select({ id: paymentMethods.id }).from(paymentMethods).where(eq(paymentMethods.userId, userId));
    const [card] = await db
      .insert(paymentMethods)
      .values({
        id: `pm_${crypto.randomUUID()}`,
        userId,
        brand: cardBrand(digits),
        last4: digits.slice(-4),
        expMonth: input.expMonth,
        expYear: input.expYear,
        isDefault: existing.length === 0,
      })
      .returning();
    const { userId: _u, ...rest } = card;
    return rest;
  }

  static async removeCard(userId: string, cardId: string) {
    const cards = await db.select().from(paymentMethods).where(eq(paymentMethods.userId, userId));
    const card = cards.find((c) => c.id === cardId);
    if (!card) throw new NotFoundError('Card not found');
    const paid = await db.select().from(subscriptions).where(eq(subscriptions.ownerId, userId));
    if (cards.length === 1 && paid.some((s) => s.plan !== 'free' && !s.cancelAtPeriodEnd)) {
      throw new BadRequestError('Cancel or downgrade your paid plan before removing your only card');
    }
    await db.delete(paymentMethods).where(and(eq(paymentMethods.id, cardId), eq(paymentMethods.userId, userId)));
    if (card.isDefault) {
      const next = cards.find((c) => c.id !== cardId);
      if (next) await db.update(paymentMethods).set({ isDefault: true }).where(eq(paymentMethods.id, next.id));
    }
  }
}
