import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { route } from '@/server/http/route';
import { OrganizationService } from '@/server/services/organization.service';

export const DELETE = route<{ organizationId: string; invitationId: string }>(async (req, { params }) => {
  const session = await requireUser(req);
  await OrganizationService.revokeInvitation(session.userId, params.organizationId, params.invitationId);
  return NextResponse.json({ success: true, message: 'Invitation revoked' });
});
