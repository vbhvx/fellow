import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/guard';
import { parseBody, route } from '@/server/http/route';
import { assertSameOrigin } from '@/server/security/same-origin';
export const dynamic = 'force-dynamic';

import { TemplateService } from '@/server/templates/template.service';
import { createFromTemplateSchema } from '@/server/validation/schemas';

export const POST = route<{ templateId: string }>(async (req, { params }) => {
  assertSameOrigin(req);
  const session = await requireUser(req);
  const { organizationId, name } = await parseBody(req, createFromTemplateSchema);
  const project = await TemplateService.createFromTemplate(session.userId, organizationId, params.templateId, name);
  return NextResponse.json({ project }, { status: 201 });
});
