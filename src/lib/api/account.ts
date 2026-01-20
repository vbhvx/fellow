/** Client calls for the account flow: settings, onboarding, API keys, billing, support, templates, insights. */
import { apiRequest } from './client';
import type { UsageSummary } from './types';

const V1 = '/api/v1';
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export interface Account {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  managedByClerk: boolean;
  prefs: {
    roleTitle?: string;
    company?: string;
    useCase?: string;
    language?: string;
    timeZone?: string;
    notifications?: { taskAssigned?: boolean; comments?: boolean; digest?: boolean };
    plan?: string;
  };
  onboarding: { step: number; completed: boolean };
  deactivated: boolean;
}
export interface ChecklistItem { id: string; label: string; done: boolean; href: string }
export interface Checklist { items: ChecklistItem[]; completed: number; total: number }
export interface ApiKeyRow { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }
export interface PlanInfo { id: string; name: string; priceCents: number; limits: Record<string, number | null> }
export interface Billing {
  organizationId: string;
  plan: string;
  subscription: { status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null };
  plans: PlanInfo[];
  paymentMethods: Array<{ id: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault: boolean }>;
  invoices: Array<{ id: string; number: string; plan: string; amountCents: number; status: string; createdAt: string }>;
  usage: UsageSummary;
}
export interface SupportThread { id: string; subject: string; status: 'open' | 'closed'; updatedAt: string }
export interface SupportMessage { id: string; author: 'user' | 'support'; body: string; createdAt: string }
export interface BoardTemplateInfo { id: string; name: string; category: string; description: string; statuses: Array<{ name: string }>; sampleTasks: Array<{ title: string }> }
export interface Insights {
  days: number;
  byStatus: Array<{ category: string; n: number }>;
  byPriority: Array<{ priority: string; n: number }>;
  created: Array<{ day: string; n: number }>;
  completed: Array<{ day: string; n: number }>;
  overdue: number;
  comments: number;
  apiRequests: Array<{ day: string; n: number }>;
}

export const accountApi = {
  get: () => apiRequest<{ account: Account }>(`${V1}/account`).then((r) => r.account),
  update: (body: { name?: string; language?: string; timeZone?: string; notifications?: Record<string, boolean> }) =>
    apiRequest<{ account: Account }>(`${V1}/account`, json('PATCH', body)).then((r) => r.account),
  onboarding: () => apiRequest<{ onboarding: { step: number; name: string; prefs: Account['prefs']; organizations: Array<{ id: string; name: string }> } }>(`${V1}/account/onboarding`).then((r) => r.onboarding),
  saveStep: (body: Record<string, unknown>) => apiRequest<{ ok: true; organizationId?: string; projectId?: string }>(`${V1}/account/onboarding`, json('POST', body)),
  finishOnboarding: () => apiRequest(`${V1}/account/onboarding/finish`, json('POST')),
  checklist: () => apiRequest<{ checklist: Checklist }>(`${V1}/account/checklist`).then((r) => r.checklist),
  deactivate: (confirm: string) => apiRequest(`${V1}/account/deactivate`, json('POST', { confirm })),
  reactivate: () => apiRequest(`${V1}/account/reactivate`, json('POST')),
  remove: (confirm: string) => apiRequest(`${V1}/account/delete`, json('POST', { confirm })),
  apiKeys: () => apiRequest<{ apiKeys: ApiKeyRow[] }>(`${V1}/account/api-keys`).then((r) => r.apiKeys),
  createApiKey: (name: string) => apiRequest<{ key: string; apiKey: ApiKeyRow }>(`${V1}/account/api-keys`, json('POST', { name })),
  revokeApiKey: (id: string) => apiRequest(`${V1}/account/api-keys/${id}`, json('DELETE')),
};

export const billingApi = {
  get: (organizationId: string) => apiRequest<{ billing: Billing }>(`${V1}/billing?organizationId=${encodeURIComponent(organizationId)}`).then((r) => r.billing),
  changePlan: (organizationId: string, plan: string) => apiRequest<{ billing: Billing }>(`${V1}/billing/plan`, json('POST', { organizationId, plan })).then((r) => r.billing),
  cancel: (organizationId: string) => apiRequest<{ billing: Billing }>(`${V1}/billing/cancel`, json('POST', { organizationId })).then((r) => r.billing),
  resume: (organizationId: string) => apiRequest<{ billing: Billing }>(`${V1}/billing/resume`, json('POST', { organizationId })).then((r) => r.billing),
  addCard: (body: { number: string; expMonth: number; expYear: number }) => apiRequest(`${V1}/billing/cards`, json('POST', body)),
  removeCard: (id: string) => apiRequest(`${V1}/billing/cards/${id}`, json('DELETE')),
};

export const supportApi = {
  list: () => apiRequest<{ threads: SupportThread[] }>(`${V1}/support/threads`).then((r) => r.threads),
  get: (id: string) => apiRequest<{ thread: SupportThread; messages: SupportMessage[] }>(`${V1}/support/threads/${id}`),
  create: (body: { subject: string; body: string }) => apiRequest<{ thread: SupportThread; messages: SupportMessage[] }>(`${V1}/support/threads`, json('POST', body)),
  reply: (id: string, body: string) => apiRequest<{ thread: SupportThread; messages: SupportMessage[] }>(`${V1}/support/threads/${id}`, json('POST', { body })),
  setStatus: (id: string, status: 'open' | 'closed') => apiRequest<{ thread: SupportThread; messages: SupportMessage[] }>(`${V1}/support/threads/${id}`, json('PATCH', { status })),
};

export const templatesApi = {
  list: () => apiRequest<{ templates: BoardTemplateInfo[] }>(`${V1}/templates`).then((r) => r.templates),
  use: (templateId: string, organizationId: string, name: string) =>
    apiRequest<{ project: { id: string } }>(`${V1}/templates/${templateId}/use`, json('POST', { organizationId, name })).then((r) => r.project),
};

export const insightsApi = {
  get: (organizationId: string, days: number) =>
    apiRequest<{ insights: Insights }>(`${V1}/organizations/${organizationId}/insights?days=${days}`).then((r) => r.insights),
};
