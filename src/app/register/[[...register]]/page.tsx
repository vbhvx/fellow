import { SignUp } from '@clerk/nextjs';
import { PLANS, PLAN_PRICES_CENTS, isPlanId } from '@/server/usage/plans';

export default function RegisterPage({ searchParams }: { searchParams: { plan?: string } }) {
  const plan = searchParams.plan && isPlanId(searchParams.plan) ? searchParams.plan : null;
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-4">
      {plan && (
        <p role="status" className="text-sm bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg px-4 py-2">
          You chose the <strong>{PLANS[plan].name}</strong> plan
          {PLAN_PRICES_CENTS[plan] > 0 ? ` ($${PLAN_PRICES_CENTS[plan] / 100}/month, simulated trial)` : ''}. It is applied when you finish setup.
        </p>
      )}
      <SignUp
        path="/register"
        signInUrl="/login"
        fallbackRedirectUrl={plan ? `/onboarding?plan=${plan}` : '/onboarding'}
      />
    </div>
  );
}
