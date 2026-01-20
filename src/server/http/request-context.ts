import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-request state for API handlers, set up by route(). Services read it to meter API usage once
 * per request and organization, however many times a request resolves the same organization.
 * Code running outside an HTTP request (tests calling services, the worker, the seed) has no
 * context and is never metered.
 */
export interface RequestContext {
  /** Organizations this request has already been counted against. */
  meteredOrganizations: Set<string>;
  /** Set for endpoints that must keep answering when the quota is spent, e.g. the usage readout. */
  unmetered: boolean;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(context, fn);
}

export function currentRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
