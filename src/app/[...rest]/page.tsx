import { notFound, redirect } from 'next/navigation';
import { unknownAddressRedirect } from '@/server/account/gate';
import { auth } from '@clerk/nextjs/server';

/**
 * Unknown addresses: dashboard when signed in, login when signed out. API paths keep their JSON
 * 404 contract, and the framework still serves real routes first.
 */
export default async function CatchAll({ params }: { params: { rest: string[] } }) {
  if (params.rest[0] === 'api') notFound();
  const { userId } = await auth();
  redirect(unknownAddressRedirect(Boolean(userId)));
}
