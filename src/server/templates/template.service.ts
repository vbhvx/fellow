import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { projects, tasks, workflowStatuses } from '@/db/schema';
import { NotFoundError } from '@/server/errors/app-error';
import { ProjectService } from '@/server/services/project.service';
import { UsageService } from '@/server/usage/usage.service';
import { getTemplate } from './catalog';

export class TemplateService {
  /**
   * Creates a project through ProjectService (so membership, role and board quota are enforced),
   * then swaps its default columns for the template's and adds the starter cards.
   */
  static async createFromTemplate(userId: string, organizationId: string, templateId: string, name: string) {
    const template = getTemplate(templateId);
    if (!template) throw new NotFoundError('Template not found');

    const project = await ProjectService.createProject(userId, organizationId, {
      name,
      description: template.id === 'blank' ? null : template.description,
    });
    if (template.id === 'blank') return project;

    await db.transaction(async (tx) => {
      // A fresh project has no cards yet, so its default columns can be replaced safely.
      await tx.delete(workflowStatuses).where(eq(workflowStatuses.projectId, project.id));
      const idByKey = new Map<string, string>();
      let position = 1000;
      for (const st of template.statuses) {
        const id = `status_${crypto.randomUUID()}`;
        idByKey.set(st.key, id);
        await tx.insert(workflowStatuses).values({
          id,
          organizationId,
          projectId: project.id,
          name: st.name,
          key: st.key,
          category: st.category,
          position,
          isDefault: Boolean(st.isDefault),
        });
        position += 1000;
      }
      const wanted = template.sampleTasks.length;
      if (wanted > 0) {
        // Starter cards count against the plan like any other card.
        await UsageService.assertWithinQuota(tx, organizationId, 'cards', { adding: wanted });
        const perStatus = new Map<string, number>();
        for (const t of template.sampleTasks) {
          const n = (perStatus.get(t.statusKey) ?? 0) + 1;
          perStatus.set(t.statusKey, n);
          await tx.insert(tasks).values({
            id: `task_${crypto.randomUUID()}`,
            organizationId,
            projectId: project.id,
            statusId: idByKey.get(t.statusKey)!,
            title: t.title,
            priority: t.priority,
            createdBy: userId,
            position: n * 1000,
          });
        }
      }
    });
    const [fresh] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, project.id), eq(projects.organizationId, organizationId)))
      .limit(1);
    return fresh;
  }
}
