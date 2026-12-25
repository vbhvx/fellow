export type GateState =
  | { known: false }
  | { known: true; userId: string; onboardingDone: boolean; step: number; deactivated: boolean };

/**
 * The page-level rules that need the database, in one place so layouts and tests agree:
 * unknown/deleted -> login, deactivated -> reactivate, onboarding unfinished -> its current step.
 * `area` is where the visitor is going: the app proper, or the onboarding wizard itself.
 */
export function gateRedirect(state: GateState, area: 'app' | 'onboarding'): string | null {
  if (!state.known) return '/login';
  if (state.deactivated) return '/reactivate';
  if (area === 'app' && !state.onboardingDone) return `/onboarding/${state.step}`;
  if (area === 'onboarding' && state.onboardingDone) return '/dashboard';
  return null;
}

/** Unknown addresses: the dashboard when logged in, login when logged out. */
export function unknownAddressRedirect(loggedIn: boolean): string {
  return loggedIn ? '/dashboard' : '/login';
}
