import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { users, projects, workflowStatuses, tasks, organizations, apiKeys } from '@/db/schema';
import { AccountService } from '@/server/account/account.service';
import { gateRedirect, unknownAddressRedirect } from '@/server/account/gate';
import { ApiKeyService } from '@/server/auth/api-keys';
import { BillingService, luhnValid } from '@/server/billing/billing.service';
import { SupportService } from '@/server/support/support.service';
import { TemplateService } from '@/server/templates/template.service';
import { InsightsService } from '@/server/services/insights.service';
import { OrganizationService } from '@/server/services/organization.service';
import { UsageService } from '@/server/usage/usage.service';
import { GET as meHandler } from '@/app/api/v1/me/route';
import { POST as createKeyHandler } from '@/app/api/v1/account/api-keys/route';
import { POST as deleteHandler } from '@/app/api/v1/account/delete/route';
import { POST as deactivateHandler } from '@/app/api/v1/account/deactivate/route';
import { GET as billingHandler } from '@/app/api/v1/billing/route';
import { addOrgMember, createUser, createWorkspace } from '../helpers/fixtures';

const url = (path: string) => `http://localhost:3000${path}`;
const bearer = (token: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  new NextRequest(url('/x'), {
    method: init.method ?? 'GET',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { authorization: `Bearer ${token}`, ...init.headers },
  });
const verify = (userId: string) => db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
const CARD = { number: '4242 4242 4242 4242', expMonth: 12, expYear: new Date().getUTCFullYear() + 3 };

describe('onboarding', () => {
  it('unlocks steps in order, creates the first org and board once, and only then can finish', async () => {
    const user = await createUser('onb');
    await expect(AccountService.finishOnboarding(user.id)).rejects.toThrow(/earlier onboarding steps/);
    await expect(
      AccountService.saveConfigurationStep(user.id, { organizationName: 'Acme', projectName: 'Board', templateId: 'blank' })
    ).rejects.toThrow(/previous steps/);

    await AccountService.saveProfileStep(user.id, { name: 'Onb Er', roleTitle: 'Lead' });
    await AccountService.savePreferencesStep(user.id, {
      useCase: 'software', timeZone: 'UTC', language: 'en', notifications: { taskAssigned: true, comments: false, digest: false },
    });
    const first = await AccountService.saveConfigurationStep(user.id, { organizationName: 'Onb Org', projectName: 'Sprint', templateId: 'software-sprint' });
    const again = await AccountService.saveConfigurationStep(user.id, { organizationName: 'Onb Org', projectName: 'Sprint', templateId: 'software-sprint' });
    expect(again).toEqual(first);
    expect(await OrganizationService.getUserOrganizations(user.id)).toHaveLength(1);

    expect((await AccountService.getOnboarding(user.id)).step).toBe(4);
    const [state] = await db.select().from(users).where(eq(users.id, user.id));
    expect(state.name).toBe('Onb Er');
    await AccountService.finishOnboarding(user.id);
    expect((await AccountService.getAccount(user.id)).onboarding.completed).toBe(true);

    const checklist = await AccountService.getChecklist(user.id);
    expect(checklist.items.find((i) => i.id === 'organization')?.done).toBe(true);
    expect(checklist.items.find((i) => i.id === 'project')?.done).toBe(true);
    expect(checklist.items.find((i) => i.id === 'api-key')?.done).toBe(false);
  });

  it('applies the plan chosen before sign-up as a simulated trial when finishing', async () => {
    const user = await createUser('plan');
    await AccountService.rememberPlan(user.id, 'pro');
    await AccountService.rememberPlan(user.id, 'not-a-plan');
    await AccountService.saveProfileStep(user.id, { name: 'P', roleTitle: 'x' });
    await AccountService.savePreferencesStep(user.id, { useCase: 'other', timeZone: 'UTC', language: 'en', notifications: { taskAssigned: true, comments: true, digest: false } });
    const { organizationId } = await AccountService.saveConfigurationStep(user.id, { organizationName: 'Trial Org', projectName: 'B', templateId: 'blank' });
    await AccountService.finishOnboarding(user.id);
    expect((await UsageService.getOrganizationPlan(organizationId)).plan).toBe('pro');
    expect((await BillingService.get(user.id, organizationId)).subscription.status).toBe('trialing');
  });
});

describe('page rules (RULES block)', () => {
  it('sends users to the right place', () => {
    expect(gateRedirect({ known: false }, 'app')).toBe('/login');
    expect(gateRedirect({ known: true, userId: 'u', onboardingDone: false, step: 2, deactivated: false }, 'app')).toBe('/onboarding/2');
    expect(gateRedirect({ known: true, userId: 'u', onboardingDone: true, step: 4, deactivated: false }, 'app')).toBeNull();
    expect(gateRedirect({ known: true, userId: 'u', onboardingDone: true, step: 4, deactivated: false }, 'onboarding')).toBe('/dashboard');
    expect(gateRedirect({ known: true, userId: 'u', onboardingDone: true, step: 4, deactivated: true }, 'app')).toBe('/reactivate');
    expect(unknownAddressRedirect(true)).toBe('/dashboard');
    expect(unknownAddressRedirect(false)).toBe('/login');
  });

  it('gateState reflects the database row', async () => {
    const user = await createUser('gate');
    await db.update(users).set({ clerkId: `clerk_${user.id}` }).where(eq(users.id, user.id));
    expect(await AccountService.gateState(`clerk_${user.id}`)).toMatchObject({ known: true, onboardingDone: false, step: 1, deactivated: false });
    await AccountService.deactivate(user.id);
    expect(await AccountService.gateState(`clerk_${user.id}`)).toMatchObject({ deactivated: true });
    await AccountService.reactivate(user.id);
    expect(await AccountService.gateState(`clerk_${user.id}`)).toMatchObject({ deactivated: false });
    expect(await AccountService.gateState('clerk_unknown')).toEqual({ known: false });
  });
});

describe('API keys', () => {
  it('need a verified email, authenticate as Bearer, are stored hashed and can be revoked', async () => {
    const user = await createUser('key');
    await expect(ApiKeyService.create(user.id, 'ci')).rejects.toThrow(/Verify your email/);
    await verify(user.id);

    const res = await createKeyHandler(bearer(user.token, { method: 'POST', body: { name: 'ci' } }));
    expect(res.status).toBe(201);
    const { key, apiKey } = await res.json();
    expect(key).toMatch(/^flw_[0-9a-f]{48}$/);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, apiKey.id));
    expect(row.keyHash).not.toContain(key);
    expect(JSON.stringify(row)).not.toContain(key);

    const me = await meHandler(bearer(key));
    expect(me.status).toBe(200);
    expect((await me.json()).user.id).toBe(user.id);

    // A key cannot manage keys or the account that issued it.
    expect((await createKeyHandler(bearer(key, { method: 'POST', body: { name: 'more' } }))).status).toBe(403);
    expect((await deleteHandler(bearer(key, { method: 'POST', body: { confirm: user.email } }))).status).toBe(403);

    await ApiKeyService.revoke(user.id, apiKey.id);
    expect((await meHandler(bearer(key))).status).toBe(401);
    await expect(ApiKeyService.revoke(user.id, apiKey.id)).rejects.toThrow(/not found/);
  });

  it('stop working while the account is deactivated and resume after reactivation', async () => {
    const user = await createUser('keydeact');
    await verify(user.id);
    const { key } = await ApiKeyService.create(user.id, 'k');
    await AccountService.deactivate(user.id);
    expect((await meHandler(bearer(key))).status).toBe(401);
    await AccountService.reactivate(user.id);
    expect((await meHandler(bearer(key))).status).toBe(200);
  });

  it('are private to their owner', async () => {
    const a = await createUser('keyA');
    const b = await createUser('keyB');
    await verify(a.id);
    const { apiKey } = await ApiKeyService.create(a.id, 'a');
    expect(await ApiKeyService.list(b.id)).toEqual([]);
    await expect(ApiKeyService.revoke(b.id, apiKey.id)).rejects.toThrow(/not found/);
  });
});

describe('same-origin and typed confirmation', () => {
  it('rejects a cross-site state change and a wrong confirmation', async () => {
    const user = await createUser('csrf');
    const cross = await deactivateHandler(bearer(user.token, { method: 'POST', body: { confirm: user.email }, headers: { origin: 'https://evil.example', host: 'localhost:3000' } }));
    expect(cross.status).toBe(403);
    const wrong = await deactivateHandler(bearer(user.token, { method: 'POST', body: { confirm: 'nope@example.com' } }));
    expect(wrong.status).toBe(422);
    const ok = await deactivateHandler(bearer(user.token, { method: 'POST', body: { confirm: user.email.toUpperCase() }, headers: { origin: 'http://localhost:3000', host: 'localhost:3000' } }));
    expect(ok.status).toBe(200);
    expect((await AccountService.getAccount(user.id)).deactivated).toBe(true);
  });
});

describe('simulated billing', () => {
  it('lets only owners change plans, needs a card, applies usage limits and invoices', async () => {
    const ws = await createWorkspace('bill');
    const member = await addOrgMember(ws.owner.id, ws.org.id);
    await expect(BillingService.get(member.id, ws.org.id)).rejects.toThrow(/Only organization owners/);
    const outsider = await createUser('outsider');
    await expect(BillingService.get(outsider.id, ws.org.id)).rejects.toThrow(/not found/);
    expect((await billingHandler(bearer(outsider.token, { method: 'GET' }))).status).toBe(422);

    await expect(BillingService.changePlan(ws.owner.id, ws.org.id, 'pro')).rejects.toThrow(/Add a payment card/);
    await expect(BillingService.addCard(ws.owner.id, { ...CARD, number: '4242 4242 4242 4241' })).rejects.toThrow(/valid card/);
    expect(luhnValid('4242424242424242')).toBe(true);
    const card = await BillingService.addCard(ws.owner.id, CARD);
    expect(card.last4).toBe('4242');
    expect(JSON.stringify(card)).not.toContain('4242424242424242');

    const upgraded = await BillingService.changePlan(ws.owner.id, ws.org.id, 'pro');
    expect(upgraded.plan).toBe('pro');
    expect(upgraded.invoices).toHaveLength(1);
    expect(upgraded.invoices[0].amountCents).toBe(1900);
    expect((await UsageService.getOrganizationPlan(ws.org.id)).limits.boards).toBe(100);

    const cancelled = await BillingService.cancel(ws.owner.id, ws.org.id);
    expect(cancelled.subscription.cancelAtPeriodEnd).toBe(true);
    expect(cancelled.plan).toBe('pro');
    expect((await BillingService.resume(ws.owner.id, ws.org.id)).subscription.cancelAtPeriodEnd).toBe(false);

    // A cancelled plan falls back to Free once its period has passed.
    await BillingService.cancel(ws.owner.id, ws.org.id);
    await db.execute(`UPDATE subscriptions SET current_period_end = NOW() - INTERVAL '1 day' WHERE organization_id = '${ws.org.id}'` as never);
    expect((await BillingService.get(ws.owner.id, ws.org.id)).plan).toBe('free');
  });

  it('keeps the only card while a paid plan is active', async () => {
    const ws = await createWorkspace('card');
    const card = await BillingService.addCard(ws.owner.id, CARD);
    await BillingService.changePlan(ws.owner.id, ws.org.id, 'enterprise');
    await expect(BillingService.removeCard(ws.owner.id, card.id)).rejects.toThrow(/Cancel or downgrade/);
  });
});

describe('templates', () => {
  it('creates a board with the template columns and starter cards, within the caller\'s membership', async () => {
    const ws = await createWorkspace('tpl');
    const project = await TemplateService.createFromTemplate(ws.owner.id, ws.org.id, 'bug-triage', 'Triage');
    const statuses = await db.select().from(workflowStatuses).where(eq(workflowStatuses.projectId, project.id));
    expect(statuses.map((s) => s.key).sort()).toEqual(['closed', 'confirmed', 'fixing', 'reported', 'verifying']);
    expect(statuses.filter((s) => s.isDefault)).toHaveLength(1);
    expect(await db.select().from(tasks).where(eq(tasks.projectId, project.id))).toHaveLength(2);

    const outsider = await createUser('tplout');
    await expect(TemplateService.createFromTemplate(outsider.id, ws.org.id, 'blank', 'x')).rejects.toThrow();
    await expect(TemplateService.createFromTemplate(ws.owner.id, ws.org.id, 'nope', 'x')).rejects.toThrow(/Template not found/);
    expect((await db.select().from(projects).where(eq(projects.organizationId, ws.org.id))).length).toBe(2);
  });
});

describe('support threads', () => {
  it('create, reply, close and reopen, private to the author', async () => {
    const a = await createUser('supA');
    const b = await createUser('supB');
    const { thread, messages } = await SupportService.create(a.id, { subject: 'Help me', body: 'It broke' });
    expect(messages.map((m) => m.author)).toEqual(['user', 'support']);
    await expect(SupportService.get(b.id, thread.id)).rejects.toThrow(/not found/i);
    expect(await SupportService.list(b.id)).toEqual([]);

    expect((await SupportService.reply(a.id, thread.id, 'more detail')).messages).toHaveLength(3);
    expect((await SupportService.setStatus(a.id, thread.id, 'closed')).thread.status).toBe('closed');
    await expect(SupportService.reply(a.id, thread.id, 'x')).rejects.toThrow(/Reopen/);
    expect((await SupportService.setStatus(a.id, thread.id, 'open')).thread.status).toBe('open');
  });
});

describe('insights', () => {
  it('reports on the organization and refuses non-members', async () => {
    const ws = await createWorkspace('ins');
    const data = await InsightsService.get(ws.owner.id, ws.org.id, 30);
    expect(data.days).toBe(30);
    const outsider = await createUser('insout');
    await expect(InsightsService.get(outsider.id, ws.org.id, 30)).rejects.toThrow(/not found/);
  });
});

describe('account deletion', () => {
  it('removes sole-member organizations and personal data, and anonymizes the user row', async () => {
    const ws = await createWorkspace('del');
    await verify(ws.owner.id);
    await ApiKeyService.create(ws.owner.id, 'k');
    await SupportService.create(ws.owner.id, { subject: 'Bye', body: 'x' });
    await AccountService.deleteAccount(ws.owner.id);

    const [row] = await db.select().from(users).where(eq(users.id, ws.owner.id));
    expect(row.deletedAt).not.toBeNull();
    expect(row.email).toMatch(/^deleted\+/);
    expect(row.clerkId).toBeNull();
    expect(await db.select().from(organizations).where(eq(organizations.id, ws.org.id))).toHaveLength(0);
    expect(await db.select().from(apiKeys).where(eq(apiKeys.userId, ws.owner.id))).toHaveLength(0);
    await expect(AccountService.getAccount(ws.owner.id)).rejects.toThrow(/not found/i);
    expect((await meHandler(bearer(ws.owner.token))).status).toBe(401); // old session tokens die with the account
  });

  it('is blocked for the only owner of an organization with other members, and keeps others\' work otherwise', async () => {
    const ws = await createWorkspace('delshared');
    const member = await addOrgMember(ws.owner.id, ws.org.id);
    await expect(AccountService.deleteAccount(ws.owner.id)).rejects.toThrow(/only owner/);

    // A member leaving keeps the organization and the cards they created.
    const [status] = await db.select().from(workflowStatuses).where(eq(workflowStatuses.projectId, ws.project.id)).limit(1);
    await db.insert(tasks).values({ id: `task_${member.id}`, organizationId: ws.org.id, projectId: ws.project.id, statusId: status.id, title: 'kept', createdBy: member.id, position: 1 });
    await AccountService.deleteAccount(member.id);
    expect(await db.select().from(tasks).where(eq(tasks.id, `task_${member.id}`))).toHaveLength(1);
    expect((await OrganizationService.getUserOrganizations(ws.owner.id))).toHaveLength(1);
  });
});
