import * as React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createProjectSchema,
  PROJECT_COLORS,
  PROJECT_ICONS,
} from '@flowbit/shared';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  FolderKanban,
  Plus,
  Users,
} from 'lucide-react';
import { Can, usePermission } from '@/components/auth/Can';
import { ProjectIcon } from '@/components/layout/ProjectIcon';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  EmptyState,
  ErrorState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { ApiClientError, projectApi, type ProjectDto, type WorkspaceDto } from '@/lib/api';

function ProjectsContent({ workspace }: { workspace: WorkspaceDto }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canCreate = usePermission(workspace.role, 'project:create');
  const canArchive = usePermission(workspace.role, 'project:archive');

  const [showArchived, setShowArchived] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [key, setKey] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [color, setColor] = React.useState<string>(PROJECT_COLORS[0]);
  const [icon, setIcon] = React.useState<string>(PROJECT_ICONS[0]);
  const [dueDate, setDueDate] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects', workspace.id, showArchived],
    queryFn: () => projectApi.list(workspace.id, showArchived),
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      name: string;
      key: string;
      description?: string | null;
      color: string;
      icon: string;
      dueDate?: string | null;
    }) => projectApi.create(workspace.id, payload),
    onSuccess: async (proj) => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspace.id] });
      setCreateOpen(false);
      setName('');
      setKey('');
      setDescription('');
      setDueDate('');
      toast({
        title: 'Project created',
        description: `${proj.key} — ${proj.name}`,
        variant: 'success',
      });
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Unable to create project.');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ projectId, archived }: { projectId: string; archived: boolean }) =>
      projectApi.update(workspace.id, projectId, { archived }),
    onSuccess: async (proj) => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspace.id] });
      toast({
        title: proj.archivedAt ? 'Project archived' : 'Project restored',
        description: proj.name,
        variant: 'info',
      });
    },
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = createProjectSchema.safeParse({
      name,
      key,
      description: description || null,
      color,
      icon,
      dueDate: dueDate ? new Date(`${dueDate}T00:00:00Z`).toISOString() : null,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Check project fields.');
      return;
    }
    createMutation.mutate(parsed.data);
  };

  const projects = projectsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Projects</h1>
          <p className="text-xs text-muted-foreground">
            Track milestones, workflow progress, and project members inside {workspace.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={showArchived ? 'primary' : 'secondary'}
            onClick={() => setShowArchived((v) => !v)}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Showing Archived' : 'Show Archived'}
          </Button>

          <Can role={workspace.role} permission="project:create">
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button variant="primary">
                  <Plus className="h-4 w-4" />
                  New Project
                </Button>
              </DialogTrigger>
              <DialogContent
                title="Create project"
                description="Each project receives a unique task prefix (e.g. FLW-1) and default workflow."
              >
                <form onSubmit={handleCreate} className="space-y-4">
                  {formError && <ErrorState description={formError} />}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Input
                        label="Project Name"
                        placeholder="Core Infrastructure"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </div>
                    <Input
                      label="Key"
                      monospace
                      placeholder="FLW"
                      value={key}
                      onChange={(e) => setKey(e.target.value.toUpperCase())}
                    />
                  </div>
                  <Input
                    label="Description"
                    placeholder="What is this project delivering?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Select
                      label="Icon"
                      value={icon}
                      onValueChange={setIcon}
                      options={PROJECT_ICONS.map((ic) => ({
                        value: ic,
                        label: ic[0]!.toUpperCase() + ic.slice(1),
                      }))}
                    />
                    <Input
                      label="Target Due Date"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-foreground">Accent Color</span>
                    <div className="flex flex-wrap gap-2">
                      {PROJECT_COLORS.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          aria-label={`Color ${swatch}`}
                          onClick={() => setColor(swatch)}
                          className={`h-7 w-7 rounded-full border-2 transition-transform ${
                            color === swatch ? 'scale-110 border-white' : 'border-border'
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <DialogClose asChild>
                      <Button variant="ghost">Cancel</Button>
                    </DialogClose>
                    <Button type="submit" variant="primary" loading={createMutation.isPending}>
                      Create Project
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </Can>
        </div>
      </div>

      {projectsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : projectsQuery.isError ? (
        <ErrorState
          description={
            projectsQuery.error instanceof Error
              ? projectsQuery.error.message
              : 'Failed to load projects.'
          }
          onRetry={() => void projectsQuery.refetch()}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No projects in this workspace"
          description="Create your first project to track tasks, deadlines, and team activity."
          action={
            canCreate ? (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((proj: ProjectDto) => {
            const pct =
              proj.taskCount > 0
                ? Math.round((proj.completedTaskCount / proj.taskCount) * 100)
                : 0;
            return (
              <div
                key={proj.id}
                className="flex flex-col justify-between rounded-[10px] border border-border bg-surface p-5 transition-colors hover:border-[#353541]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/w/${workspace.slug}/projects/${proj.id}`}
                      className="flex items-center gap-3 min-w-0 group"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-border text-white"
                        style={{ backgroundColor: `${proj.color}25`, borderColor: `${proj.color}55` }}
                      >
                        <span style={{ color: proj.color }}>
                          <ProjectIcon icon={proj.icon} />
                        </span>
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                          {proj.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {proj.key}
                        </div>
                      </div>
                    </Link>

                    {proj.archivedAt && (
                      <Badge variant="muted">Archived</Badge>
                    )}
                  </div>

                  <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {proj.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-5 space-y-3">
                  <ProgressBar
                    value={pct}
                    label={`${proj.completedTaskCount}/${proj.taskCount} tasks done`}
                  />

                  <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {proj.memberCount}
                      </span>
                      {proj.dueDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {new Date(proj.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canArchive && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={proj.archivedAt ? `Restore ${proj.name}` : `Archive ${proj.name}`}
                          onClick={() =>
                            archiveMutation.mutate({
                              projectId: proj.id,
                              archived: !proj.archivedAt,
                            })
                          }
                        >
                          {proj.archivedAt ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      )}
                      <Button asChild size="sm" variant="secondary">
                        <Link to={`/w/${workspace.slug}/projects/${proj.id}`}>
                          Overview
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ProjectsPage() {
  return (
    <WorkspaceShell breadcrumbs={[{ label: 'Projects' }]}>
      {({ workspace }) => <ProjectsContent workspace={workspace} />}
    </WorkspaceShell>
  );
}
