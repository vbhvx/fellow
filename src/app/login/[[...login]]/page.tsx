import { SignIn } from '@clerk/nextjs';

// Clerk handles password, OAuth, email codes and two-factor. After sign-in it returns to the page
// that was first requested (?redirect_url=), otherwise the dashboard (which forwards to onboarding
// when it is not finished, or to /reactivate for a deactivated account).
export default function LoginPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <SignIn path="/login" signUpUrl="/register" fallbackRedirectUrl="/dashboard" />
    </div>
  );
}
