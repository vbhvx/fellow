import { describe, it, expect, beforeAll } from 'vitest';
import { TaskService } from '@/server/services/task.service';
import { ProjectService } from '@/server/services/project.service';
import { WorkflowService } from '@/server/services/workflow.service';
import { CommentService } from '@/server/services/comment.service';
import { OrganizationService } from '@/server/services/organization.service';
import { pool } from '@/db/client';
import { addOrgMember, createUser, createWorkspace } from '../helpers/fixtures';

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;

describe('parent task links stay inside the project', () => {
  let a: Workspace;
  let b: Workspace;
  let foreignTask: { id: string };

  beforeAll(async () => {
    a = await createWorkspace('parentA');
    b = await createWorkspace('parentB');
    foreignTask = await TaskService.createTask(b.owner.id, b.project.id, { title: 'B secret', statusId: b.todo.id });
  });

  it('rejects a parent from another organization on create', async () => {
    await expect(
      TaskService.createTask(a.owner.id, a.project.id, { title: 'child', statusId: a.todo.id, parentTaskId: foreignTask.id })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects a parent from another organization on update', async () => {
    const child = await TaskService.createTask(a.owner.id, a.project.id, { title: 'child', statusId: a.todo.id });
    await expect(TaskService.updateTask(a.owner.id, child.id, { parentTaskId: foreignTask.id })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('rejects a task as its own parent', async () => {
    const t = await TaskService.createTask(a.owner.id, a.project.id, { title: 'loop', statusId: a.todo.id });
    await expect(TaskService.updateTask(a.owner.id, t.id, { parentTaskId: t.id })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('accepts a parent in the same project, and clearing it', async () => {
    const parent = await TaskService.createTask(a.owner.id, a.project.id, { title: 'parent', statusId: a.todo.id });
    const child = await TaskService.createTask(a.owner.id, a.project.id, {
      title: 'child',
      statusId: a.todo.id,
      parentTaskId: parent.id,
    });
    expect(child.parentTaskId).toBe(parent.id);
    const cleared = await TaskService.updateTask(a.owner.id, child.id, { parentTaskId: null });
    expect(cleared.parentTaskId).toBeNull();
  });

  it('still lets a member of the same org link tasks', async () => {
    const member = await addOrgMember(a.owner.id, a.org.id, 'member');
    const parent = await TaskService.createTask(member.id, a.project.id, { title: 'p', statusId: a.todo.id });
    const child = await TaskService.createTask(member.id, a.project.id, { title: 'c', statusId: a.todo.id, parentTaskId: parent.id });
    expect(child.parentTaskId).toBe(parent.id);
  });
});

describe('a viewer made project lead stays read-only', () => {
  it('cannot rename the project, add columns, add members, or delete tasks', async () => {
    const ws = await createWorkspace('viewerLead');
    const viewer = await addOrgMember(ws.owner.id, ws.org.id, 'viewer');
    const other = await addOrgMember(ws.owner.id, ws.org.id, 'member');
    await ProjectService.setProjectMember(ws.owner.id, ws.project.id, viewer.id, 'lead');
    const task = await TaskService.createTask(ws.owner.id, ws.project.id, { title: 't', statusId: ws.todo.id });

    await expect(ProjectService.updateProject(viewer.id, ws.project.id, { name: 'hijacked' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      WorkflowService.createWorkflowStatus(viewer.id, ws.project.id, { name: 'X', key: 'x' })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(ProjectService.setProjectMember(viewer.id, ws.project.id, other.id, 'lead')).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(TaskService.deleteTask(viewer.id, task.id)).rejects.toMatchObject({ statusCode: 403 });

    // ...while a member who leads the project keeps those powers.
    await ProjectService.setProjectMember(ws.owner.id, ws.project.id, other.id, 'lead');
    const renamed = await ProjectService.updateProject(other.id, ws.project.id, { name: 'renamed' });
    expect(renamed.name).toBe('renamed');
  });
});

describe('comment moderation follows the org role', () => {
  it('a guest made project lead cannot delete other people\'s comments', async () => {
    const ws = await createWorkspace('guestLead');
    const guest = await createUser('guest');
    const invite = await OrganizationService.inviteMember(ws.owner.id, ws.org.id, { email: guest.email, role: 'guest' });
    await OrganizationService.acceptInvitation(guest.id, invite.token);
    await ProjectService.setProjectMember(ws.owner.id, ws.project.id, guest.id, 'lead');

    const task = await TaskService.createTask(ws.owner.id, ws.project.id, { title: 't', statusId: ws.todo.id });
    const ownersComment = await CommentService.createComment(ws.owner.id, task.id, 'from the owner');
    const guestsComment = await CommentService.createComment(guest.id, task.id, 'from the guest');

    await expect(CommentService.deleteComment(guest.id, ownersComment.id)).rejects.toMatchObject({ statusCode: 403 });
    await expect(CommentService.deleteComment(guest.id, guestsComment.id)).resolves.toEqual({ success: true });
  });

  it('an author demoted to viewer can no longer edit or delete their comment', async () => {
    const ws = await createWorkspace('demoted');
    const member = await addOrgMember(ws.owner.id, ws.org.id, 'member');
    const task = await TaskService.createTask(ws.owner.id, ws.project.id, { title: 't', statusId: ws.todo.id });
    const comment = await CommentService.createComment(member.id, task.id, 'before demotion');

    await pool.query(`UPDATE organization_memberships SET role = 'viewer' WHERE organization_id = $1 AND user_id = $2`, [
      ws.org.id,
      member.id,
    ]);

    await expect(CommentService.updateComment(member.id, comment.id, 'edited')).rejects.toMatchObject({ statusCode: 403 });
    await expect(CommentService.deleteComment(member.id, comment.id)).rejects.toMatchObject({ statusCode: 403 });
    // The owner can still moderate it.
    await expect(CommentService.deleteComment(ws.owner.id, comment.id)).resolves.toEqual({ success: true });
  });
});
