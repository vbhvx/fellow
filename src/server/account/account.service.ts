import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  apiKeys,
  notifications,
  organizationInvitations,
  organizationMemberships,
  organizations,
  paymentMethods,
  projectMemberships,
  projects,
  subscriptions,
  supportThreads,
  tasks,
  users,
  type UserPrefs,
} from '@/db/schema';
import { BadRequestError, ConflictError, NotFoundError } from '@/server/errors/app-error';
import { OrganizationService } from '@/server/services/organization.service';
import { TemplateService } from '@/server/templates/template.service';
import { BillingService } from '@/server/billing/billing.service';
import { isPlanId } from '@/server/usage/plans';
import { clerkEmailVerified, deleteClerkUser, revokeClerkSessions, type ClerkOutcome } from './clerk-admin';

export const ONBOARDING_STEPS = 4;

async function loadUser(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || user.deletedAt) throw new NotFoundError('User not found');
  return user;
}

export class AccountService {
  static async getAccount(userId: string) {
    let user = await loadUser(userId);
    if (!user.emailVerifiedAt) {
      // Verification happens in Clerk; pick it up when the user is back in the app.
      if ((await clerkEmailVerified(user.clerkId)) === true) {
        [user] = await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId)).returning();
      }
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
      managedByClerk: Boolean(user.clerkId),
      prefs: user.prefs,
      onboarding: { step: user.onboardingStep, completed: Boolean(user.onboardingCompletedAt) },
      deactivated: Boolean(user.deactivatedAt),
      createdAt: user.createdAt,
    };
  }

  /** Cheap lookup for the route-group layouts that enforce the onboarding and deactivation rules. */
  static async gateState(clerkId: string) {
    const [user] = await db
      .select({
        id: users.id,
        step: users.onboardingStep,
        completed: users.onboardingCompletedAt,
        deactivated: users.deactivatedAt,
        deleted: users.deletedAt,
      })
      .from(users)
      .where(eq(users.clerkId, clerkId))
      .limit(1);
    if (!user || user.deleted) return { known: false as const };
    return {
      known: true as const,
      userId: user.id,
      onboardingDone: Boolean(user.completed),
      step: user.step,
      deactivated: Boolean(user.deactivated),
    };
  }

  static async updateSettings(
    userId: string,
    input: { name?: string; language?: string; timeZone?: string; notifications?: UserPrefs['notifications'] }
  ) {
    const user = await loadUser(userId);
    const prefs: UserPrefs = { ...user.prefs };
    if (input.language !== undefined) prefs.language = input.language;
    if (input.timeZone !== undefined) prefs.timeZone = input.timeZone;
    if (input.notifications) prefs.notifications = { ...prefs.notifications, ...input.notifications };
    await db
      .update(users)
      .set({ prefs, ...(input.name ? { name: input.name } : {}), updatedAt: new Date() })
      .where(eq(users.id, userId));
    return this.getAccount(userId);
  }

  // --- Onboarding -------------------------------------------------------------------------------

  static async getOnboarding(userId: string) {
    const user = await loadUser(userId);
    const owned = await db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizationMemberships)
      .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
      .where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.role, 'owner')));
    return {
      step: user.onboardingStep,
      completed: Boolean(user.onboardingCompletedAt),
      name: user.name,
      prefs: user.prefs,
      organizations: owned,
    };
  }

  private static advance(current: number, done: number) {
    return Math.min(Math.max(current, done + 1), ONBOARDING_STEPS);
  }

  static async saveProfileStep(userId: string, input: { name: string; roleTitle: string; company?: string }) {
    const user = await loadUser(userId);
    const prefs: UserPrefs = { ...user.prefs, roleTitle: input.roleTitle, company: input.company || undefined };
    await db
      .update(users)
      .set({ name: input.name, prefs, onboardingStep: this.advance(user.onboardingStep, 1), updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  static async savePreferencesStep(
    userId: string,
    input: { useCase: string; timeZone: string; language: string; notifications: NonNullable<UserPrefs['notifications']> }
  ) {
    const user = await loadUser(userId);
    if (user.onboardingStep < 2) throw new BadRequestError('Complete the profile step first');
    const prefs: UserPrefs = { ...user.prefs, ...input };
    await db
      .update(users)
      .set({ prefs, onboardingStep: this.advance(user.onboardingStep, 2), updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  /**
   * Step 3 creates the first organization and board. Retrying (or going back and forward) reuses
   * what was already created instead of duplicating it.
   */
  static async saveConfigurationStep(
    userId: string,
    input: { organizationName: string; projectName: string; templateId: string }
  ) {
    const user = await loadUser(userId);
    if (user.onboardingStep < 3) throw new BadRequestError('Complete the previous steps first');
    const prefs: UserPrefs = { ...user.prefs };

    let organizationId = prefs.onboardingOrgId;
    if (organizationId) {
      const [mem] = await db
        .select({ id: organizationMemberships.id })
        .from(organizationMemberships)
        .where(and(eq(organizationMemberships.organizationId, organizationId), eq(organizationMemberships.userId, userId)))
        .limit(1);
      if (!mem) organizationId = undefined;
    }
    if (!organizationId) {
      const org = await OrganizationService.createOrganization(userId, { name: input.organizationName });
      organizationId = org.id;
      prefs.onboardingOrgId = org.id;
    } else if (input.organizationName) {
      await db.update(organizations).set({ name: input.organizationName }).where(eq(organizations.id, organizationId));
    }

    if (!prefs.onboardingProjectId) {
      const project = await TemplateService.createFromTemplate(userId, organizationId, input.templateId, input.projectName);
      prefs.onboardingProjectId = project.id;
    }

    await db
      .update(users)
      .set({ prefs, onboardingStep: this.advance(user.onboardingStep, 3), updatedAt: new Date() })
      .where(eq(users.id, userId));
    return { organizationId, projectId: prefs.onboardingProjectId! };
  }

  static async finishOnboarding(userId: string) {
    const user = await loadUser(userId);
    if (user.onboardingCompletedAt) return;
    if (user.onboardingStep < ONBOARDING_STEPS) throw new BadRequestError('Finish the earlier onboarding steps first');
    const plan = user.prefs.plan;
    if (plan && isPlanId(plan) && plan !== 'free' && user.prefs.onboardingOrgId) {
      // The plan chosen on the pricing page starts as a simulated trial subscription, no card needed.
      await BillingService.startTrial(userId, user.prefs.onboardingOrgId, plan).catch(() => {});
    }
    await db.update(users).set({ onboardingCompletedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  }

  /** Remembers the plan chosen before sign-up. Only a known plan id is accepted. */
  static async rememberPlan(userId: string, plan: string) {
    if (!isPlanId(plan)) return;
    const user = await loadUser(userId);
    if (user.onboardingCompletedAt || user.prefs.plan === plan) return;
    await db.update(users).set({ prefs: { ...user.prefs, plan } }).where(eq(users.id, userId));
  }

  static async getChecklist(userId: string) {
    const user = await loadUser(userId);
    const one = async (q: Promise<Array<{ n: number }>>) => Number((await q)[0]?.n ?? 0) > 0;
    const orgs = await one(
      db.select({ n: sql<number>`count(*)` }).from(organizationMemberships).where(eq(organizationMemberships.userId, userId))
    );
    const project = await one(
      db.select({ n: sql<number>`count(*)` }).from(projects).where(eq(projects.createdBy, userId))
    );
    const invited = await one(
      db.select({ n: sql<number>`count(*)` }).from(organizationInvitations).where(eq(organizationInvitations.createdBy, userId))
    );
    const task = await one(db.select({ n: sql<number>`count(*)` }).from(tasks).where(eq(tasks.createdBy, userId)));
    const key = await one(
      db.select({ n: sql<number>`count(*)` }).from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    );
    const items = [
      { id: 'organization', label: 'Set up your organization', done: orgs, href: '/organizations/new' },
      { id: 'verify-email', label: 'Verify your email', done: Boolean(user.emailVerifiedAt), href: '/account' },
      { id: 'project', label: 'Create your first project', done: project, href: '/templates' },
      { id: 'invite', label: 'Invite a teammate', done: invited, href: '/dashboard' },
      { id: 'task', label: 'Add your first task', done: task, href: '/dashboard' },
      { id: 'api-key', label: 'Create an API key', done: key, href: '/security' },
    ];
    return { items, completed: items.filter((i) => i.done).length, total: items.length };
  }

  // --- Lifecycle --------------------------------------------------------------------------------

  /** Keeps all data; API keys stop working while deactivated; Clerk sessions are revoked. */
  static async deactivate(userId: string): Promise<{ clerk: ClerkOutcome }> {
    const user = await loadUser(userId);
    await db.update(users).set({ deactivatedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
    return { clerk: await revokeClerkSessions(user.clerkId) };
  }

  static async reactivate(userId: string) {
    await loadUser(userId);
    await db.update(users).set({ deactivatedAt: null, updatedAt: new Date() }).where(eq(users.id, userId));
  }

  /**
   * Permanent. Removes the user's personal data and everything they own alone, anonymizes the
   * users row (other members' cards and comments keep a valid author reference) and deletes the
   * Clerk identity when the backend key is configured. Blocked while the user is the only owner
   * of an organization that still has other members, so nobody is left without an owner.
   */
  static async deleteAccount(userId: string): Promise<{ clerk: ClerkOutcome }> {
    const user = await loadUser(userId);

    await db.transaction(async (tx) => {
      const memberships = await tx
        .select()
        .from(organizationMemberships)
        .where(eq(organizationMemberships.userId, userId));

      const soleOrgIds: string[] = [];
      for (const m of memberships) {
        const others = await tx
          .select({ userId: organizationMemberships.userId, role: organizationMemberships.role })
          .from(organizationMemberships)
          .where(and(eq(organizationMemberships.organizationId, m.organizationId), ne(organizationMemberships.userId, userId)));
        if (others.length === 0) soleOrgIds.push(m.organizationId);
        else if (m.role === 'owner' && !others.some((o) => o.role === 'owner')) {
          throw new ConflictError(
            'You are the only owner of an organization that has other members. Make another member an owner or remove them first.'
          );
        }
      }

      // Organizations where the user is the only member go away entirely (projects, tasks, comments cascade).
      // Tasks reference workflow statuses without cascade, so clear those first.
      if (soleOrgIds.length > 0) {
        await tx.execute(sql`DELETE FROM tasks WHERE organization_id IN (${sql.join(soleOrgIds.map((i) => sql`${i}`), sql`, `)})`);
        await tx.delete(organizations).where(inArray(organizations.id, soleOrgIds));
      }

      await tx.delete(projectMemberships).where(eq(projectMemberships.userId, userId));
      await tx.delete(organizationMemberships).where(eq(organizationMemberships.userId, userId));
      await tx.delete(notifications).where(eq(notifications.recipientId, userId));
      await tx.delete(apiKeys).where(eq(apiKeys.userId, userId));
      await tx.delete(paymentMethods).where(eq(paymentMethods.userId, userId));
      await tx.delete(supportThreads).where(eq(supportThreads.userId, userId));
      await tx.delete(subscriptions).where(eq(subscriptions.ownerId, userId));
      await tx
        .update(tasks)
        .set({ assigneeId: null })
        .where(eq(tasks.assigneeId, userId));

      await tx
        .update(users)
        .set({
          email: `deleted+${userId}@deleted.invalid`,
          name: 'Deleted user',
          passwordHash: null,
          clerkId: null,
          prefs: {},
          emailVerifiedAt: null,
          deletedAt: new Date(),
          deactivatedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    });

    return { clerk: await deleteClerkUser(user.clerkId) };
  }
}
