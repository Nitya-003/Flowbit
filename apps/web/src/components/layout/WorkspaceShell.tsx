import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createWorkspaceSchema } from '@flowbit/shared';
import {
  Building2,
  ChevronsUpDown,
  FolderKanban,
  LogOut,
  MailWarning,
  Palette,
  Plus,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ErrorState,
  Input,
  Skeleton,
  useToast,
  type CommandItem,
} from '@/components/ui';
import { AppShell, type BreadcrumbItem } from '@/components/layout/AppShell';
import { ApiClientError, authApi, workspaceApi, type WorkspaceDto } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useUiStore } from '@/stores/ui-store';

interface WorkspaceShellProps {
  breadcrumbs: readonly BreadcrumbItem[];
  extraCommands?: readonly CommandItem[];
  children: (ctx: { workspace: WorkspaceDto }) => React.ReactNode;
}

export function WorkspaceShell({
  breadcrumbs,
  extraCommands = [],
  children,
}: WorkspaceShellProps) {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setActiveWorkspaceSlug = useUiStore((s) => s.setActiveWorkspaceSlug);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [wsName, setWsName] = React.useState('');
  const [wsError, setWsError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [resending, setResending] = React.useState(false);

  const workspacesQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => workspaceApi.list(),
    enabled: Boolean(user),
  });

  const workspaces = workspacesQuery.data ?? [];
  const activeWorkspace =
    workspaces.find((w) => w.slug === slug) ?? workspaces[0] ?? null;

  React.useEffect(() => {
    if (activeWorkspace) {
      setActiveWorkspaceSlug(activeWorkspace.slug);
    }
  }, [activeWorkspace, setActiveWorkspaceSlug]);

  React.useEffect(() => {
    if (!workspacesQuery.isLoading && !workspacesQuery.isError && workspaces.length === 0) {
      navigate('/onboarding', { replace: true });
    }
  }, [workspacesQuery.isLoading, workspacesQuery.isError, workspaces.length, navigate]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setWsError(null);
    const parsed = createWorkspaceSchema.safeParse({ name: wsName });
    if (!parsed.success) {
      setWsError(parsed.error.issues[0]?.message ?? 'Invalid workspace name.');
      return;
    }
    setCreating(true);
    try {
      const created = await workspaceApi.create(parsed.data);
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setWsName('');
      setCreateOpen(false);
      toast({
        title: 'Workspace created',
        description: `Switched to ${created.name}.`,
        variant: 'success',
      });
      navigate(`/w/${created.slug}/projects`);
    } catch (err) {
      setWsError(
        err instanceof ApiClientError ? err.message : 'Unable to create workspace.',
      );
    } finally {
      setCreating(false);
    }
  };

  if (workspacesQuery.isLoading) {
    return (
      <div className="min-h-screen bg-background p-6 space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (workspacesQuery.isError) {
    return (
      <div className="min-h-screen bg-background p-6 flex items-center justify-center">
        <ErrorState
          description={
            workspacesQuery.error instanceof Error
              ? workspacesQuery.error.message
              : 'Failed to load workspaces.'
          }
          onRetry={() => void workspacesQuery.refetch()}
        />
      </div>
    );
  }

  if (!activeWorkspace) {
    return null;
  }

  const navItems = [
    {
      label: 'Projects',
      to: `/w/${activeWorkspace.slug}/projects`,
      icon: <FolderKanban className="h-4 w-4" />,
    },
    {
      label: 'Members & Invites',
      to: `/w/${activeWorkspace.slug}/members`,
      icon: <Users className="h-4 w-4" />,
    },
    {
      label: 'Design System',
      to: '/design',
      icon: <Palette className="h-4 w-4" />,
    },
  ];

  const commandItems: CommandItem[] = [
    ...extraCommands,
    {
      id: 'nav-projects',
      label: 'Go to Projects',
      group: 'Navigation',
      icon: <FolderKanban className="h-4 w-4" />,
      onSelect: () => navigate(`/w/${activeWorkspace.slug}/projects`),
    },
    {
      id: 'nav-members',
      label: 'Go to Members & Invitations',
      group: 'Navigation',
      icon: <Users className="h-4 w-4" />,
      onSelect: () => navigate(`/w/${activeWorkspace.slug}/members`),
    },
    {
      id: 'create-workspace',
      label: 'Create new workspace',
      group: 'Workspaces',
      icon: <Plus className="h-4 w-4" />,
      onSelect: () => setCreateOpen(true),
    },
    ...workspaces.map((ws) => ({
      id: `switch-${ws.id}`,
      label: `Switch to ${ws.name}`,
      group: 'Workspaces',
      icon: <Building2 className="h-4 w-4" />,
      onSelect: () => navigate(`/w/${ws.slug}/projects`),
    })),
  ];

  const workspaceSwitcher = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Switch workspace"
          className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-border bg-elevated px-3 py-2 text-left transition-colors hover:border-[#353541] focus-visible:outline-none focus-visible:shadow-focus"
        >
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-foreground">
              {activeWorkspace.name}
            </div>
            <div className="truncate font-mono text-[11px] text-muted-foreground">
              {activeWorkspace.role}
            </div>
          </div>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Your Workspaces</DropdownMenuLabel>
        {workspaces.map((ws) => (
          <DropdownMenuItem
            key={ws.id}
            onSelect={() => navigate(`/w/${ws.slug}/projects`)}
          >
            <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="truncate flex-1">{ws.name}</span>
            {ws.id === activeWorkspace.id && (
              <Badge variant="primary" className="px-1.5 py-0 text-[10px]">
                Active
              </Badge>
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          <span>Create Workspace</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const sidebarFooter = user ? (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="truncate text-xs font-medium text-foreground">{user.name}</div>
        <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
      </div>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Sign out"
        onClick={async () => {
          await logout();
          queryClient.clear();
          navigate('/login', { replace: true });
        }}
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  ) : null;

  return (
    <>
      <AppShell
        navItems={navItems}
        breadcrumbs={[{ label: activeWorkspace.name, to: `/w/${activeWorkspace.slug}/projects` }, ...breadcrumbs]}
        commandItems={commandItems}
        sidebarHeader={workspaceSwitcher}
        sidebarFooter={sidebarFooter}
      >
        {user && !user.emailVerifiedAt && (
          <div className="mb-6 flex flex-col gap-3 rounded-[10px] border border-warning/40 bg-warning/10 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-warning">
              <MailWarning className="h-4 w-4 shrink-0" />
              <span>
                Please verify your email address ({user.email}) to secure your account.
              </span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              loading={resending}
              onClick={async () => {
                setResending(true);
                try {
                  await authApi.resendVerification();
                  toast({
                    title: 'Verification email sent',
                    description: 'Check your inbox for the verification link.',
                    variant: 'success',
                  });
                } finally {
                  setResending(false);
                }
              }}
            >
              Resend Verification
            </Button>
          </div>
        )}

        {children({ workspace: activeWorkspace })}
      </AppShell>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent
          title="Create workspace"
          description="Workspaces isolate projects, tasks, workflows, and team members."
        >
          <form onSubmit={handleCreateWorkspace} className="space-y-4">
            <Input
              label="Workspace Name"
              placeholder="Acme Engineering"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              error={wsError ?? undefined}
            />
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button type="submit" variant="primary" loading={creating}>
                Create Workspace
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
