import { NextRequest, NextResponse } from 'next/server';
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

const REQUEST_ID_HEADER = 'x-request-id';
const VALID_REQUEST_ID = /^[A-Za-z0-9_-]{8,128}$/;

// Pages that need a signed-in user. API routes answer 401 themselves so non-browser clients
// using a Bearer token keep working.
const isProtectedPage = createRouteMatcher([
  '/dashboard(.*)',
  '/organizations(.*)',
  '/projects(.*)',
  '/settings(.*)',
  '/onboarding(.*)',
  '/templates(.*)',
  '/insights(.*)',
  '/inbox(.*)',
  '/billing(.*)',
  '/security(.*)',
  '/help(.*)',
  '/account(.*)',
  '/reactivate(.*)',
]);
// Clerk's sign-in and sign-up screens; a signed-in user has no business on them.
const isAuthPage = createRouteMatcher(['/login(.*)', '/register(.*)']);

// Assigns every API request a correlation id (honouring a sane upstream one) and exposes it on
// both the request seen by route handlers and the response returned to the client.
export default clerkMiddleware(async (auth, req: NextRequest) => {
  // Rules: logged-out on a protected page -> login with a return-to; logged-in on login/signup -> dashboard.
  // Onboarding, deactivation and unknown addresses are enforced server-side in the route-group
  // layouts and the [...rest] catch-all, because they need the database (this runs on the edge).
  if (isProtectedPage(req)) {
    const { userId } = await auth();
    if (!userId) {
      const login = new URL('/login', req.url);
      login.searchParams.set('redirect_url', `${req.nextUrl.pathname}${req.nextUrl.search}`);
      return NextResponse.redirect(login);
    }
  } else if (isAuthPage(req)) {
    const { userId } = await auth();
    if (userId) return NextResponse.redirect(new URL('/dashboard', req.url));
  }

  if (!req.nextUrl.pathname.startsWith('/api/')) return NextResponse.next();

  const incoming = req.headers.get(REQUEST_ID_HEADER);
  const requestId = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : `req_${crypto.randomUUID()}`;

  const headers = new Headers(req.headers);
  headers.set(REQUEST_ID_HEADER, requestId);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
});

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
