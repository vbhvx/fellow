/** Board presets ("templates"): a column set plus a few starter cards. Kept in code, like plans. */
export interface BoardTemplate {
  id: string;
  name: string;
  category: 'Engineering' | 'Marketing' | 'General';
  description: string;
  statuses: Array<{ name: string; key: string; category: 'backlog' | 'unstarted' | 'started' | 'completed' | 'cancelled'; isDefault?: boolean }>;
  sampleTasks: Array<{ title: string; statusKey: string; priority: 'urgent' | 'high' | 'medium' | 'low' | 'none' }>;
}

export const TEMPLATES: BoardTemplate[] = [
  {
    id: 'blank',
    name: 'Blank board',
    category: 'General',
    description: 'The standard five columns: Backlog, To Do, In Progress, In Review, Done.',
    statuses: [
      { name: 'Backlog', key: 'backlog', category: 'backlog' },
      { name: 'To Do', key: 'todo', category: 'unstarted', isDefault: true },
      { name: 'In Progress', key: 'in_progress', category: 'started' },
      { name: 'In Review', key: 'in_review', category: 'started' },
      { name: 'Done', key: 'done', category: 'completed' },
    ],
    sampleTasks: [],
  },
  {
    id: 'software-sprint',
    name: 'Software sprint',
    category: 'Engineering',
    description: 'Plan a sprint with a backlog, review and release column.',
    statuses: [
      { name: 'Backlog', key: 'backlog', category: 'backlog' },
      { name: 'Sprint', key: 'sprint', category: 'unstarted', isDefault: true },
      { name: 'In Progress', key: 'in_progress', category: 'started' },
      { name: 'In Review', key: 'in_review', category: 'started' },
      { name: 'Released', key: 'released', category: 'completed' },
    ],
    sampleTasks: [
      { title: 'Write the sprint goal', statusKey: 'sprint', priority: 'high' },
      { title: 'Break the epic into cards', statusKey: 'backlog', priority: 'medium' },
      { title: 'Set up the release checklist', statusKey: 'backlog', priority: 'low' },
    ],
  },
  {
    id: 'bug-triage',
    name: 'Bug triage',
    category: 'Engineering',
    description: 'Move reports from reported to verified fixes.',
    statuses: [
      { name: 'Reported', key: 'reported', category: 'backlog', isDefault: true },
      { name: 'Confirmed', key: 'confirmed', category: 'unstarted' },
      { name: 'Fixing', key: 'fixing', category: 'started' },
      { name: 'Verifying', key: 'verifying', category: 'started' },
      { name: 'Closed', key: 'closed', category: 'completed' },
    ],
    sampleTasks: [
      { title: 'Reproduce the login timeout', statusKey: 'reported', priority: 'urgent' },
      { title: 'Add a regression test', statusKey: 'confirmed', priority: 'medium' },
    ],
  },
  {
    id: 'content-calendar',
    name: 'Content calendar',
    category: 'Marketing',
    description: 'Ideas through to published posts.',
    statuses: [
      { name: 'Ideas', key: 'ideas', category: 'backlog' },
      { name: 'Planned', key: 'planned', category: 'unstarted', isDefault: true },
      { name: 'Writing', key: 'writing', category: 'started' },
      { name: 'Review', key: 'review', category: 'started' },
      { name: 'Published', key: 'published', category: 'completed' },
    ],
    sampleTasks: [
      { title: 'Outline the launch post', statusKey: 'planned', priority: 'high' },
      { title: 'Collect customer quotes', statusKey: 'ideas', priority: 'low' },
    ],
  },
];

export const getTemplate = (id: string) => TEMPLATES.find((t) => t.id === id);
