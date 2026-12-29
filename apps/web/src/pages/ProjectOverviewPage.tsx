import * as React from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PROJECT_COLORS,
  PROJECT_ICONS,
  updateProjectSchema,
} from '@flowbit/shared';
import {
  Activity,
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AiBreakdownDrawer } from '@/components/ai/AiBreakdownDrawer';
import { AiRiskPanel } from '@/components/ai/AiRiskPanel';
import { AiSummarizeDrawer } from '@/components/ai/AiSummarizeDrawer';
import { TaskDetailDrawer } from '@/components/ai/TaskDetailDrawer';
import { Can, usePermission } from '@/components/auth/Can';
import { ProjectIcon } from '@/components/layout/ProjectIcon';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import {
  AvatarStack,
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  EmptyState,
  ErrorState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import {
  ApiClientError,
  projectApi,
  workspaceApi,
  type WorkspaceDto,
} from '@/lib/api';

function ProjectOverviewContent({ workspace }: { workspace: WorkspaceDto }) {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const canEdit = usePermission(workspace.role, 'project:update');
  const canArchive = usePermission(workspace.role, 'project:archive');
  const canManageMembers = usePermission(workspace.role, 'project:manage_members');
  const canCreateTask = usePermission(workspace.role, 'task:create');

  const [editOpen, setEditOpen] = React.useState(false);
  const [taskOpen, setTaskOpen] = React.useState(false);
  const [taskTitle, setTaskTitle] = React.useState('');
  const [taskPriority, setTaskPriority] = React.useState('MEDIUM');
  const [taskDueAt, setTaskDueAt] = React.useState('');

  const [selectedUserId, setSelectedUserId] = React.useState('');
  const [memberRole, setMemberRole] = React.useState<'LEAD' | 'CONTRIBUTOR' | 'VIEWER'>(
    'CONTRIBUTOR',
  );
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['project-overview', workspace.id, projectId],
    queryFn: () => projectApi.overview(workspace.id, projectId!),
    enabled: Boolean(projectId),
  });

  const tasksQuery = useQuery({
    queryKey: ['project-tasks', workspace.id, projectId],
    queryFn: () => projectApi.listTasks(workspace.id, projectId!),
    enabled: Boolean(projectId),
  });

  const wsMembersQuery = useQuery({
    queryKey: ['workspace-members', workspace.id],
    queryFn: () => workspaceApi.listMembers(workspace.id),
    enabled: canManageMembers,
  });

  const overview = overviewQuery.data;

  const [editName, setEditName] = React.useState('');
  const [editDesc, setEditDesc] = React.useState('');
  const [editColor, setEditColor] = React.useState<string>(PROJECT_COLORS[0]);
  const [editIcon, setEditIcon] = React.useState<string>(PROJECT_ICONS[0]);
  const [editDue, setEditDue] = React.useState('');

  React.useEffect(() => {
    if (overview?.project) {
      setEditName(overview.project.name);
      setEditDesc(overview.project.description ?? '');
      setEditColor(overview.project.color);
      setEditIcon(overview.project.icon);
      setEditDue(
        overview.project.dueDate ? overview.project.dueDate.slice(0, 10) : '',
      );
    }
  }, [overview?.project]);

  const updateMutation = useMutation({
    mutationFn: (body: {
      name?: string;
      description?: string | null;
      color?: string;
      icon?: string;
      dueDate?: string | null;
      archived?: boolean;
    }) => projectApi.update(workspace.id, projectId!, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspace.id, projectId],
      });
      await queryClient.invalidateQueries({ queryKey: ['projects', workspace.id] });
      setEditOpen(false);
      toast({ title: 'Project updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update.',
        variant: 'danger',
      });
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      projectApi.addMember(workspace.id, projectId!, {
        userId: selectedUserId,
        role: memberRole,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspace.id, projectId],
      });
      setSelectedUserId('');
      toast({ title: 'Project member updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Unable to add member',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      projectApi.removeMember(workspace.id, projectId!, userId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspace.id, projectId],
      });
      toast({ title: 'Member removed from project', variant: 'info' });
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      projectApi.createTask(workspace.id, projectId!, {
        title: taskTitle,
        priority: taskPriority,
        dueAt: taskDueAt ? new Date(`${taskDueAt}T17:00:00Z`).toISOString() : null,
      }),
    onSuccess: async (task) => {
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspace.id, projectId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['project-tasks', workspace.id, projectId],
      });
      setTaskTitle('');
      setTaskDueAt('');
      setTaskOpen(false);
      toast({
        title: 'Task created',
        description: `${task.key}: ${task.title}`,
        variant: 'success',
      });
    },
  });

  if (overviewQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (overviewQuery.isError || !overview) {
    return (
      <ErrorState
        description={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Unable to load project overview.'
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const { project } = overview;

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = updateProjectSchema.safeParse({
      name: editName,
      description: editDesc || null,
      color: editColor,
      icon: editIcon,
      dueDate: editDue ? new Date(`${editDue}T00:00:00Z`).toISOString() : null,
    });
    if (!parsed.success) {
      toast({
        title: 'Validation error',
        description: parsed.error.issues[0]?.message ?? 'Invalid project details.',
        variant: 'danger',
      });
      return;
    }
    updateMutation.mutate(parsed.data);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <section className="rounded-[10px] border border-border bg-surface p-6 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-4">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border"
              style={{ backgroundColor: `${project.color}25`, borderColor: `${project.color}66` }}
            >
              <span style={{ color: project.color }}>
                <ProjectIcon icon={project.icon} className="h-6 w-6" />
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-foreground">{project.name}</h1>
                <span className="font-mono text-xs text-muted-foreground rounded border border-border bg-elevated px-2 py-0.5">
                  {project.key}
                </span>
                {project.archivedAt && <Badge variant="muted">Archived</Badge>}
              </div>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {project.description || 'No project description provided yet.'}
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
                {project.dueDate && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Due {new Date(project.dueDate).toLocaleDateString()}
                  </span>
                )}
                <AvatarStack
                  users={overview.members.map((m) => ({
                    id: m.userId,
                    name: m.name,
                    avatarUrl: m.avatarUrl,
                  }))}
                  size="sm"
                  max={4}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AiSummarizeDrawer
              workspaceId={workspace.id}
              projectId={project.id}
              projectKey={project.key}
              onSelectTask={(tid) => setSelectedTaskId(tid)}
            />

            <Can role={workspace.role} permission="task:create">
              <AiBreakdownDrawer
                workspaceId={workspace.id}
                projectId={project.id}
                projectKey={project.key}
              />
            </Can>

            {canCreateTask && (
              <Dialog open={taskOpen} onOpenChange={setTaskOpen}>
                <DialogTrigger asChild>
                  <Button variant="primary" size="sm">
                    <Plus className="h-4 w-4" />
                    New Task
                  </Button>
                </DialogTrigger>
                <DialogContent title={`New task in ${project.key}`}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (taskTitle.trim().length >= 2) {
                        createTaskMutation.mutate();
                      }
                    }}
                    className="space-y-4"
                  >
                    <Input
                      label="Task Title"
                      placeholder="Implement webhook signature verification"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Select
                        label="Priority"
                        value={taskPriority}
                        onValueChange={setTaskPriority}
                        options={[
                          { value: 'LOW', label: 'Low' },
                          { value: 'MEDIUM', label: 'Medium' },
                          { value: 'HIGH', label: 'High' },
                          { value: 'URGENT', label: 'Urgent' },
                        ]}
                      />
                      <Input
                        label="Due Date"
                        type="date"
                        value={taskDueAt}
                        onChange={(e) => setTaskDueAt(e.target.value)}
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <DialogClose asChild>
                        <Button variant="ghost">Cancel</Button>
                      </DialogClose>
                      <Button
                        type="submit"
                        variant="primary"
                        loading={createTaskMutation.isPending}
                      >
                        Create Task
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            )}

            <Drawer>
              <DrawerTrigger asChild>
                <Button variant="secondary" size="sm">
                  <Users className="h-4 w-4" />
                  Members ({overview.members.length})
                </Button>
              </DrawerTrigger>
              <DrawerContent
                title="Project Members"
                description="Assign workspace members to this project."
              >
                <div className="space-y-6">
                  {canManageMembers && (
                    <div className="space-y-3 rounded-[10px] border border-border bg-elevated p-4">
                      <Select
                        label="Workspace Member"
                        placeholder="Choose member"
                        value={selectedUserId}
                        onValueChange={setSelectedUserId}
                        options={(wsMembersQuery.data ?? []).map((m) => ({
                          value: m.userId,
                          label: `${m.name} (${m.role})`,
                        }))}
                      />
                      <Select
                        label="Project Role"
                        value={memberRole}
                        onValueChange={(v) =>
                          setMemberRole(v as 'LEAD' | 'CONTRIBUTOR' | 'VIEWER')
                        }
                        options={[
                          { value: 'LEAD', label: 'Lead' },
                          { value: 'CONTRIBUTOR', label: 'Contributor' },
                          { value: 'VIEWER', label: 'Viewer' },
                        ]}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        className="w-full"
                        disabled={!selectedUserId}
                        loading={addMemberMutation.isPending}
                        onClick={() => addMemberMutation.mutate()}
                      >
                        <UserPlus className="h-4 w-4" />
                        Add / Update Member
                      </Button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {overview.members.map((pm) => (
                      <div
                        key={pm.id}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-border bg-elevated/60 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-foreground">
                            {pm.name}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {pm.role} · {pm.email}
                          </div>
                        </div>
                        {canManageMembers && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${pm.name} from project`}
                            onClick={() => removeMemberMutation.mutate(pm.userId)}
                          >
                            <Trash2 className="h-4 w-4 text-danger" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </DrawerContent>
            </Drawer>

            <Can role={workspace.role} permission="project:update">
              <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </DialogTrigger>
                <DialogContent title="Edit project">
                  <form onSubmit={handleEditSubmit} className="space-y-4">
                    <Input
                      label="Project Name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                    <Input
                      label="Description"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Select
                        label="Icon"
                        value={editIcon}
                        onValueChange={setEditIcon}
                        options={PROJECT_ICONS.map((ic) => ({
                          value: ic,
                          label: ic[0]!.toUpperCase() + ic.slice(1),
                        }))}
                      />
                      <Input
                        label="Due Date"
                        type="date"
                        value={editDue}
                        onChange={(e) => setEditDue(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {PROJECT_COLORS.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => setEditColor(swatch)}
                          className={`h-7 w-7 rounded-full border-2 ${
                            editColor === swatch ? 'border-white' : 'border-border'
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                    <div className="flex justify-end gap-2">
                      <DialogClose asChild>
                        <Button variant="ghost">Cancel</Button>
                      </DialogClose>
                      {canEdit && (
                        <Button
                          type="submit"
                          variant="primary"
                          loading={updateMutation.isPending}
                        >
                          Save Changes
                        </Button>
                      )}
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            </Can>

            {canArchive && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  updateMutation.mutate({ archived: !project.archivedAt })
                }
              >
                <Archive className="h-3.5 w-3.5" />
                {project.archivedAt ? 'Unarchive' : 'Archive'}
              </Button>
            )}
          </div>
        </div>

        <ProgressBar
          value={overview.completionPercent}
          label={`Overall Completion (${overview.completedTasks} of ${overview.totalTasks} tasks done)`}
        />
      </section>

      {/* Metrics & Breakdown */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Total Tasks</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-foreground">
            {overview.totalTasks}
          </div>
        </div>
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Completed</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-success">
            {overview.completedTasks}
          </div>
        </div>
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">In Progress</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-primary">
            {overview.inProgressTasks}
          </div>
        </div>
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Upcoming Deadlines</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-warning">
            {overview.upcomingDeadlines.length}
          </div>
        </div>
      </div>

      {/* Upcoming Deadlines + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Upcoming Deadlines</h2>
            <Badge variant="muted" icon={<Clock className="h-3 w-3" />}>
              {overview.upcomingDeadlines.length} scheduled
            </Badge>
          </div>

          {overview.upcomingDeadlines.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No upcoming deadlines"
              description="Tasks with due dates that are not yet completed will appear here."
            />
          ) : (
            <div className="space-y-2">
              {overview.upcomingDeadlines.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-border bg-elevated/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.key}
                      </span>
                      <span className="truncate text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {item.statusName}
                      {item.assigneeName ? ` · ${item.assigneeName}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge variant={item.priority === 'URGENT' ? 'danger' : 'warning'}>
                      {new Date(item.dueAt).toLocaleDateString()}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[10px] border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Recent Activity</h2>
            <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>

          {overview.recentActivity.length === 0 ? (
            <EmptyState
              title="No activity recorded"
              description="Project updates, member changes, and task events appear here."
            />
          ) : (
            <div className="space-y-2">
              {overview.recentActivity.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 rounded-[10px] border border-border bg-elevated/40 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground">
                      {log.actorName ?? 'System'}{' '}
                      <span className="font-mono text-primary">{log.action}</span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {log.entityType} · {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Tasks at Risk (Deterministic Rules + 1-line AI Reason) */}
      <AiRiskPanel
        workspaceId={workspace.id}
        projectId={project.id}
        onSelectTask={(tid) => setSelectedTaskId(tid)}
      />

      {/* Project Tasks List (Opens Task Drawer with Comments, Catch Me Up, Suggest Assignees) */}
      <section className="rounded-[10px] border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Project Tasks</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {(tasksQuery.data ?? []).length} tasks
          </span>
        </div>

        {tasksQuery.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : tasksQuery.isError ? (
          <ErrorState
            description="Unable to load project tasks."
            onRetry={() => void tasksQuery.refetch()}
          />
        ) : (tasksQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No tasks yet"
            description="Create a task manually or use Break down with AI."
          />
        ) : (
          <div className="space-y-2">
            {(tasksQuery.data ?? []).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTaskId(t.id)}
                className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-border bg-elevated/50 px-4 py-2.5 text-left transition-colors hover:border-[#353541] focus-visible:outline-none focus-visible:shadow-focus"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="font-mono text-xs text-primary shrink-0">{t.key}</span>
                  <span className="truncate text-sm font-medium text-foreground">
                    {t.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.estimate && (
                    <Badge variant="muted">{t.estimate} pts</Badge>
                  )}
                  <Badge variant={t.priority === 'URGENT' ? 'danger' : 'neutral'}>
                    {t.priority}
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <TaskDetailDrawer
        open={Boolean(selectedTaskId)}
        onOpenChange={(next) => {
          if (!next) setSelectedTaskId(null);
        }}
        workspaceId={workspace.id}
        projectId={project.id}
        workspaceRole={workspace.role}
        task={(tasksQuery.data ?? []).find((t) => t.id === selectedTaskId) ?? null}
      />
    </div>
  );
}

export function ProjectOverviewPage() {
  return (
    <WorkspaceShell breadcrumbs={[{ label: 'Projects' }, { label: 'Overview' }]}>
      {({ workspace }) => <ProjectOverviewContent workspace={workspace} />}
    </WorkspaceShell>
  );
}
