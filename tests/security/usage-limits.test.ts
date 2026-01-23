import { describe, it, expect, beforeAll } from 'vitest';
import { NextRequest } from 'next/server';
import { OrganizationService } from '@/server/services/organization.service';
import { ProjectService } from '@/server/services/project.service';
import { TaskService } from '@/server/services/task.service';
import { UsageService } from '@/server/usage/usage.service';
import { PLANS } from '@/server/usage/plans';
import { QuotaExceededError } from '@/server/errors/app-error';
import { POST as createProjectHandler } from '@/app/api/v1/organizations/[organizationId]/projects/route';
import { POST as createTaskHandler } from '@/app/api/v1/projects/[projectId]/tasks/route';
import { GET as getProjectHandler } from '@/app/api/v1/projects/[projectId]/route';
import { GET as listProjectsHandler } from '@/app/api/v1/organizations/[organizationId]/projects/route';
import { PATCH as updateTaskHandler } from '@/app/api/v1/tasks/[taskId]/route';
import { GET as searchHandler } from '@/app/api/v1/search/route';
import { GET as usageHandler } from '@/app/api/v1/organizations/[organizationId]/usage/route';
import { addOrgMember, createUser, createWorkspace } from '../helpers/fixtures';

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;

const url = (path: string) => `http://localhost:3000${path}`;
const post = (token: string, path: string, body: unknown) =>
  new NextRequest(url(path), {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { authorization: `Bearer ${token}`, 'x-request-id': 'req_quota_test' },
  });

describe('Enclave quotas: new organizations start on the free plan', () => {
  it('reports free limits for a new org', async () => {
    const ws = await createWorkspace('plan');
    expect(await UsageService.getOrganizationPlan(ws.org.id)).toEqual({ plan: 'free', limits: PLANS.free.limits });
  });
});

describe('Enclave quotas: boards', () => {
  let ws: Workspace;
  beforeAll(async () => {
    ws = await createWorkspace('boards'); // one board already
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { boards: 2 });
  });

  it('allows boards up to the limit, then refuses with a typed 402', async () => {
    await ProjectService.createProject(ws.owner.id, ws.org.id, { name: 'second' });
    const err = await ProjectService.createProject(ws.owner.id, ws.org.id, { name: 'third' }).catch((e) => e);
    expect(err).toBeInstanceOf(QuotaExceededError);
    expect(err.statusCode).toBe(402);
    expect(err.details).toEqual({ metric: 'boards', plan: 'free', limit: 2, used: 2 });
  });

  it('returns the documented error body over HTTP', async () => {
    const res = await createProjectHandler(post(ws.owner.token, `/api/v1/organizations/${ws.org.id}/projects`, { name: 'x' }), {
      params: { organizationId: ws.org.id },
    });
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({
      error: {
        code: 'QUOTA_EXCEEDED',
        message: 'This organization has reached its limit of 2 boards on the Free plan.',
        requestId: 'req_quota_test',
        details: { metric: 'boards', plan: 'free', limit: 2, used: 2 },
      },
    });
  });

  it('frees a slot when a board is archived, and charges it again on unarchive', async () => {
    await ProjectService.updateProject(ws.owner.id, ws.project.id, { archived: true });
    const replacement = await ProjectService.createProject(ws.owner.id, ws.org.id, { name: 'replacement' });
    expect(replacement.id).toBeDefined();

    await expect(ProjectService.updateProject(ws.owner.id, ws.project.id, { archived: false })).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
    });
    // Other edits to an archived board are not quota-checked.
    await expect(ProjectService.updateProject(ws.owner.id, ws.project.id, { name: 'renamed' })).resolves.toBeDefined();
  });

  it('enterprise is unlimited', async () => {
    await UsageService.setOrganizationPlan(ws.org.id, 'enterprise');
    await expect(ProjectService.createProject(ws.owner.id, ws.org.id, { name: 'unlimited' })).resolves.toBeDefined();
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { boards: 2 });
  });
});

describe('Enclave quotas: member seats', () => {
  it('counts members plus pending invitations, and frees a seat on revoke', async () => {
    const ws = await createWorkspace('seats'); // owner holds 1 seat
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { members: 3 });

    await addOrgMember(ws.owner.id, ws.org.id, 'member'); // seat 2
    const pending = await OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: 'pending@example.com', role: 'member' }); // seat 3

    await expect(
      OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: 'over@example.com', role: 'member' })
    ).rejects.toMatchObject({ statusCode: 402, details: { metric: 'members', limit: 3, used: 3 } });

    await OrganizationService.revokeInvitation(ws.owner.id, ws.org.id, pending.invitation.id);
    await expect(
      OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: 'next@example.com', role: 'member' })
    ).resolves.toBeDefined();
  });

  it('refuses to accept an invitation if the plan shrank, and leaves it usable', async () => {
    const ws = await createWorkspace('shrink');
    const invitee = await createUser('invitee');
    const invite = await OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: invitee.email, role: 'member' });
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { members: 1 });

    await expect(OrganizationService.acceptInvitation(invitee.id, invite.token)).rejects.toMatchObject({ statusCode: 402 });

    await UsageService.setOrganizationPlan(ws.org.id, 'pro');
    await expect(OrganizationService.acceptInvitation(invitee.id, invite.token)).resolves.toMatchObject({
      organizationId: ws.org.id,
    });
  });
});

describe('Enclave quotas: cards', () => {
  it('counts live cards only', async () => {
    const ws = await createWorkspace('cards');
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { cards: 2 });
    const first = await TaskService.createTask(ws.owner.id, ws.project.id, { title: '1', statusId: ws.todo.id });
    await TaskService.createTask(ws.owner.id, ws.project.id, { title: '2', statusId: ws.todo.id });

    const res = await createTaskHandler(
      post(ws.owner.token, `/api/v1/projects/${ws.project.id}/tasks`, { title: '3', statusId: ws.todo.id }),
      { params: { projectId: ws.project.id } }
    );
    expect(res.status).toBe(402);
    expect((await res.json()).error.details).toEqual({ metric: 'cards', plan: 'free', limit: 2, used: 2 });

    await TaskService.deleteTask(ws.owner.id, first.id);
    await expect(TaskService.createTask(ws.owner.id, ws.project.id, { title: '3', statusId: ws.todo.id })).resolves.toBeDefined();
  });

  it('never overshoots the limit under concurrent creates', async () => {
    const ws = await createWorkspace('cardrace');
    const member = await addOrgMember(ws.owner.id, ws.org.id, 'member');
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { cards: 5 });

    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        TaskService.createTask(i % 2 ? member.id : ws.owner.id, ws.project.id, { title: `race ${i}`, statusId: ws.todo.id })
      )
    );
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const refused = results.filter((r) => r.status === 'rejected' && (r.reason as QuotaExceededError).code === 'QUOTA_EXCEEDED');
    expect(ok).toBe(5);
    expect(refused).toHaveLength(7);
    expect(await UsageService.countUsage(ws.org.id, 'cards')).toBe(5);
  });

  it('one organization at its limit does not affect another', async () => {
    const full = await createWorkspace('fullorg');
    const other = await createWorkspace('otherorg');
    await UsageService.setOrganizationPlan(full.org.id, 'free', { cards: 0 });

    await expect(TaskService.createTask(full.owner.id, full.project.id, { title: 'x', statusId: full.todo.id })).rejects.toMatchObject({
      statusCode: 402,
    });
    await expect(TaskService.createTask(other.owner.id, other.project.id, { title: 'x', statusId: other.todo.id })).resolves.toBeDefined();
  });
});

describe('Enclave quotas: API requests per organization per day', () => {
  const get = (token: string, path: string) =>
    new NextRequest(url(path), { headers: { authorization: `Bearer ${token}`, 'x-request-id': 'req_meter_test' } });

  it('counts each request once, then answers 429 with Retry-After and a typed body', async () => {
    const ws = await createWorkspace('meter');
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { apiRequests: 3 });
    const task = await TaskService.createTask(ws.owner.id, ws.project.id, { title: 't', statusId: ws.todo.id });
    // Service calls outside an HTTP request are not metered.
    expect(await UsageService.apiRequestsThisPeriod(ws.org.id)).toBe(0);

    // PATCH resolves the project several times internally; it still counts as one request.
    const patch = await updateTaskHandler(
      new NextRequest(url(`/api/v1/tasks/${task.id}`), {
        method: 'PATCH',
        body: JSON.stringify({ title: 'renamed' }),
        headers: { authorization: `Bearer ${ws.owner.token}` },
      }),
      { params: { taskId: task.id } }
    );
    expect(patch.status).toBe(200);
    expect(await UsageService.apiRequestsThisPeriod(ws.org.id)).toBe(1);

    for (let i = 0; i < 2; i++) {
      const ok = await getProjectHandler(get(ws.owner.token, `/api/v1/projects/${ws.project.id}`), { params: { projectId: ws.project.id } });
      expect(ok.status).toBe(200);
    }

    const res = await getProjectHandler(get(ws.owner.token, `/api/v1/projects/${ws.project.id}`), { params: { projectId: ws.project.id } });
    expect(res.status).toBe(429);
    const retryAfter = Number(res.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(24 * 60 * 60);
    const { error } = await res.json();
    expect(error).toMatchObject({
      code: 'USAGE_LIMIT_EXCEEDED',
      requestId: 'req_meter_test',
      details: { metric: 'apiRequests', plan: 'free', limit: 3, used: 3, retryAfterSeconds: retryAfter },
    });
    expect(new Date(error.details.resetsAt).getTime()).toBeGreaterThan(Date.now());
    // The counter settles at the limit instead of growing with refused requests.
    expect(await UsageService.apiRequestsThisPeriod(ws.org.id)).toBe(3);

    // Org-scoped list and search routes are metered too.
    const list = await listProjectsHandler(get(ws.owner.token, `/api/v1/organizations/${ws.org.id}/projects`), {
      params: { organizationId: ws.org.id },
    });
    expect(list.status).toBe(429);
    const search = await searchHandler(get(ws.owner.token, `/api/v1/search?organizationId=${ws.org.id}&q=t`));
    expect(search.status).toBe(429);
  });

  it('does not let outsiders spend another organization\'s allowance, nor bleed across tenants', async () => {
    const a = await createWorkspace('meterA');
    const b = await createWorkspace('meterB');
    await UsageService.setOrganizationPlan(a.org.id, 'free', { apiRequests: 1 });

    for (let i = 0; i < 3; i++) {
      const res = await getProjectHandler(get(b.owner.token, `/api/v1/projects/${a.project.id}`), { params: { projectId: a.project.id } });
      expect(res.status).toBe(404);
    }
    expect(await UsageService.apiRequestsThisPeriod(a.org.id)).toBe(0);

    expect((await getProjectHandler(get(a.owner.token, `/api/v1/projects/${a.project.id}`), { params: { projectId: a.project.id } })).status).toBe(200);
    expect((await getProjectHandler(get(a.owner.token, `/api/v1/projects/${a.project.id}`), { params: { projectId: a.project.id } })).status).toBe(429);
    // B is unaffected by A being out of requests.
    expect((await getProjectHandler(get(b.owner.token, `/api/v1/projects/${b.project.id}`), { params: { projectId: b.project.id } })).status).toBe(200);
  });

  it('unlimited plans are still counted', async () => {
    const ws = await createWorkspace('meterEnt');
    await UsageService.setOrganizationPlan(ws.org.id, 'enterprise');
    for (let i = 0; i < 4; i++) {
      const res = await getProjectHandler(get(ws.owner.token, `/api/v1/projects/${ws.project.id}`), { params: { projectId: ws.project.id } });
      expect(res.status).toBe(200);
    }
    expect(await UsageService.apiRequestsThisPeriod(ws.org.id)).toBe(4);
  });
});

describe('GET /organizations/:id/usage', () => {
  const get = (token: string, orgId: string) =>
    usageHandler(new NextRequest(url(`/api/v1/organizations/${orgId}/usage`), { headers: { authorization: `Bearer ${token}` } }), {
      params: { organizationId: orgId },
    });

  it('shows plan, limits and usage to any member, and keeps working once the allowance is spent', async () => {
    const ws = await createWorkspace('summary');
    const viewer = await addOrgMember(ws.owner.id, ws.org.id, 'viewer');
    await OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: 'later@example.com', role: 'member' });
    await TaskService.createTask(ws.owner.id, ws.project.id, { title: 't', statusId: ws.todo.id });
    await UsageService.setOrganizationPlan(ws.org.id, 'free', { apiRequests: 1 });

    // Spend the allowance.
    await getProjectHandler(
      new NextRequest(url(`/api/v1/projects/${ws.project.id}`), { headers: { authorization: `Bearer ${ws.owner.token}` } }),
      { params: { projectId: ws.project.id } }
    );

    const res = await get(viewer.token, ws.org.id);
    expect(res.status).toBe(200);
    const { usage } = await res.json();
    expect(usage).toMatchObject({
      organizationId: ws.org.id,
      plan: { id: 'free', name: 'Free' },
      metrics: {
        boards: { used: 1, limit: PLANS.free.limits.boards },
        members: { used: 2, limit: PLANS.free.limits.members, pendingInvitations: 1 },
        cards: { used: 1, limit: PLANS.free.limits.cards },
        apiRequests: { used: 1, limit: 1 },
      },
    });
    expect(new Date(usage.period.end).getTime() - new Date(usage.period.start).getTime()).toBe(24 * 60 * 60 * 1000);
    // Reading usage does not itself count.
    expect(await UsageService.apiRequestsThisPeriod(ws.org.id)).toBe(1);
  });

  it('is a 404 for non-members and a 401 without a session', async () => {
    const ws = await createWorkspace('summaryPriv');
    const outsider = await createUser('outsider');
    expect((await get(outsider.token, ws.org.id)).status).toBe(404);
    const anon = await usageHandler(new NextRequest(url(`/api/v1/organizations/${ws.org.id}/usage`)), {
      params: { organizationId: ws.org.id },
    });
    expect(anon.status).toBe(401);
  });
});
