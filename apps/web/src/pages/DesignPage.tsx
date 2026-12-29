import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleDot,
  Clock,
  Command,
  Copy,
  Flame,
  FolderKanban,
  Layers,
  MoreHorizontal,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import {
  AvatarStack,
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FlowbitLogo,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  useToast,
  type CommandItem,
  type DataColumn,
} from '@/components/ui';
import { useUiStore } from '@/stores/ui-store';

interface SampleTask {
  id: string;
  key: string;
  title: string;
  status: 'todo' | 'in_progress' | 'blocked' | 'done';
  priority: 'urgent' | 'normal' | 'low';
  assignees: { id: string; name: string }[];
}

const SAMPLE_TASKS: readonly SampleTask[] = [
  {
    id: '1',
    key: 'FLW-101',
    title: 'Implement rotating refresh token reuse detection',
    status: 'in_progress',
    priority: 'urgent',
    assignees: [
      { id: 'u1', name: 'Ava Patel' },
      { id: 'u2', name: 'Marcus Lin' },
    ],
  },
  {
    id: '2',
    key: 'FLW-102',
    title: 'Add keyboard navigation to project selector',
    status: 'done',
    priority: 'normal',
    assignees: [{ id: 'u3', name: 'Elena Rostova' }],
  },
  {
    id: '3',
    key: 'FLW-103',
    title: 'Enforce workspace_id boundary on attachment downloads',
    status: 'blocked',
    priority: 'urgent',
    assignees: [
      { id: 'u1', name: 'Ava Patel' },
      { id: 'u4', name: 'Noah Kim' },
      { id: 'u5', name: 'Samira Chen' },
      { id: 'u6', name: 'Liam Brooks' },
      { id: 'u7', name: 'Zoe Vance' },
    ],
  },
  {
    id: '4',
    key: 'FLW-104',
    title: 'Audit WCAG AA contrast across elevated surfaces',
    status: 'todo',
    priority: 'low',
    assignees: [{ id: 'u2', name: 'Marcus Lin' }],
  },
];

const COLOR_TOKENS = [
  { name: 'Background', varName: '--bg', hex: '#050505', usage: 'App canvas' },
  { name: 'Surface', varName: '--surface', hex: '#0E0E11', usage: 'Cards, sidebar, inputs' },
  { name: 'Elevated', varName: '--elevated', hex: '#16161B', usage: 'Dialogs, popovers, active tab' },
  { name: 'Border', varName: '--border', hex: '#26262E', usage: '1px structural hairlines' },
  { name: 'Text', varName: '--text', hex: '#F5F5F7', usage: 'Primary readable copy' },
  { name: 'Muted Text', varName: '--text-muted', hex: '#9A9AA8', usage: 'Metadata & helper copy' },
  { name: 'Primary Violet', varName: '--primary', hex: '#8B5CF6', usage: 'Focus ring & accents' },
  { name: 'Primary Fill', varName: '--primary-fill', hex: '#7C3AED', usage: 'Primary CTA button fill' },
  { name: 'Cyan', varName: '--cyan', hex: '#22D3EE', usage: 'Logo/progress gradient end' },
  { name: 'Success', varName: '--success', hex: '#34D399', usage: 'Done / verified status' },
  { name: 'Warning', varName: '--warning', hex: '#FBBF24', usage: 'Pending / attention' },
  { name: 'Danger', varName: '--danger', hex: '#FB7185', usage: 'Errors & destructive state' },
] as const;

function renderStatusBadge(status: SampleTask['status']) {
  switch (status) {
    case 'done':
      return (
        <Badge variant="success" icon={<CheckCircle2 className="h-3 w-3" />}>
          Done
        </Badge>
      );
    case 'in_progress':
      return (
        <Badge variant="primary" icon={<Clock className="h-3 w-3" />}>
          In Progress
        </Badge>
      );
    case 'blocked':
      return (
        <Badge variant="danger" icon={<AlertCircle className="h-3 w-3" />}>
          Blocked
        </Badge>
      );
    case 'todo':
      return (
        <Badge variant="neutral" icon={<CircleDot className="h-3 w-3" />}>
          Todo
        </Badge>
      );
  }
}

function renderPriorityBadge(priority: SampleTask['priority']) {
  switch (priority) {
    case 'urgent':
      return (
        <Badge variant="warning" icon={<Flame className="h-3 w-3" />}>
          Urgent
        </Badge>
      );
    case 'normal':
      return <Badge variant="muted">Normal</Badge>;
    case 'low':
      return <Badge variant="muted">Low</Badge>;
  }
}

export function DesignPage() {
  const { toast } = useToast();
  const { setCommandPaletteOpen } = useUiStore();
  const [selectValue, setSelectValue] = React.useState('member');
  const [tableMode, setTableMode] = React.useState<'ready' | 'loading' | 'empty' | 'error'>('ready');
  const [inputValue, setInputValue] = React.useState('FLW-101');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const columns: DataColumn<SampleTask>[] = [
    {
      key: 'key',
      header: 'ID',
      sortable: true,
      render: (row) => (
        <span className="font-mono text-xs font-medium text-muted-foreground">
          {row.key}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Task',
      sortable: true,
      render: (row) => <span className="font-medium text-foreground">{row.title}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => renderStatusBadge(row.status),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (row) => renderPriorityBadge(row.priority),
    },
    {
      key: 'assignees',
      header: 'Assignees',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end">
          <AvatarStack users={row.assignees} size="sm" max={3} />
        </div>
      ),
    },
  ];

  const commandItems: CommandItem[] = [
    {
      id: 'toast-success',
      label: 'Trigger success toast',
      group: 'Design System Actions',
      shortcut: 'T',
      icon: <CheckCircle2 className="h-4 w-4" />,
      onSelect: () =>
        toast({
          title: 'Task updated',
          description: 'FLW-101 moved to In Progress.',
          variant: 'success',
        }),
    },
    {
      id: 'open-dialog',
      label: 'Open sample dialog',
      group: 'Design System Actions',
      shortcut: 'D',
      icon: <Layers className="h-4 w-4" />,
      onSelect: () => setDialogOpen(true),
    },
    {
      id: 'open-drawer',
      label: 'Open sample drawer',
      group: 'Design System Actions',
      shortcut: 'R',
      icon: <FolderKanban className="h-4 w-4" />,
      onSelect: () => setDrawerOpen(true),
    },
  ];

  const navItems = [
    { label: 'Design System', to: '/design', icon: <Palette className="h-4 w-4" /> },
    { label: 'Workspaces', to: '/app', icon: <Layers className="h-4 w-4" /> },
  ];

  return (
    <AppShell
      navItems={navItems}
      breadcrumbs={[{ label: 'Flowbit' }, { label: 'Design System' }]}
      commandItems={commandItems}
      sidebarFooter={
        <div className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">8px Grid</span> · 10px Radius · AA
        </div>
      }
      topBarActions={
        <Button
          size="sm"
          variant="primary"
          onClick={() => setCommandPaletteOpen(true)}
        >
          <Command className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Palette</span>
        </Button>
      }
    >
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Hero Header */}
        <section className="rounded-[10px] border border-border bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-elevated px-3 py-1 text-xs text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Flowbit Design System v1</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Calm, dense developer primitives
              </h1>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Built on an 8px spacing grid, 10px radius, 1px borders, soft violet focus
                rings, 150–200ms reduced-motion-aware transitions, and WCAG AA contrast.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <FlowbitLogo size="lg" />
            </div>
          </div>
          <div className="mt-6 max-w-md">
            <ProgressBar value={68} label="Milestone Progress (Violet-to-Cyan Gradient)" />
          </div>
        </section>

        {/* Color Tokens */}
        <section aria-labelledby="tokens-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="tokens-heading" className="text-base font-semibold text-foreground">
              1. Color Tokens &amp; Typography
            </h2>
            <span className="font-mono text-xs text-muted-foreground">
              Inter + JetBrains Mono
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {COLOR_TOKENS.map((token) => (
              <div
                key={token.varName}
                className="flex items-center gap-3 rounded-[10px] border border-border bg-surface p-3"
              >
                <div
                  className="h-10 w-10 shrink-0 rounded-[8px] border border-border"
                  style={{ backgroundColor: token.hex }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-foreground">
                    {token.name}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {token.hex} · {token.varName}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {token.usage}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Buttons & Badges */}
        <section aria-labelledby="buttons-heading" className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-[10px] border border-border bg-surface p-6 space-y-4">
            <h2 id="buttons-heading" className="text-base font-semibold text-foreground">
              2. Buttons (All Variants &amp; States)
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">
                <Plus className="h-4 w-4" />
                Primary CTA
              </Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="primary">Small</Button>
              <Button size="md" variant="secondary">Medium</Button>
              <Button size="lg" variant="outline">Large</Button>
              <Button loading variant="primary">Saving...</Button>
              <Button disabled variant="secondary">Disabled</Button>
            </div>
          </div>

          <div className="rounded-[10px] border border-border bg-surface p-6 space-y-4">
            <h2 className="text-base font-semibold text-foreground">
              3. Badges &amp; Avatar Stack (Never Color Alone)
            </h2>
            <div className="flex flex-wrap gap-2">
              {renderStatusBadge('todo')}
              {renderStatusBadge('in_progress')}
              {renderStatusBadge('blocked')}
              {renderStatusBadge('done')}
              {renderPriorityBadge('urgent')}
              <Badge variant="cyan" icon={<Sparkles className="h-3 w-3" />}>
                Release 1.0
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Default stack (max 4)</span>
                <AvatarStack users={SAMPLE_TASKS[2]!.assignees} max={4} />
              </div>
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Compact stack</span>
                <AvatarStack users={SAMPLE_TASKS[2]!.assignees} max={2} size="sm" />
              </div>
            </div>
          </div>
        </section>

        {/* Form Controls */}
        <section aria-labelledby="inputs-heading" className="rounded-[10px] border border-border bg-surface p-6 space-y-4">
          <h2 id="inputs-heading" className="text-base font-semibold text-foreground">
            4. Inputs &amp; Select
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Task Key (Monospace)"
              monospace
              leftIcon={<Search className="h-4 w-4" />}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              hint="Uses JetBrains Mono"
            />
            <Input
              label="Project Slug (Error State)"
              defaultValue="invalid slug!"
              error="Slug may only contain lowercase letters and hyphens"
            />
            <Input
              label="Disabled Input"
              defaultValue="ws_locked_scope"
              disabled
            />
            <Select
              label="Workspace Role"
              value={selectValue}
              onValueChange={setSelectValue}
              options={[
                { value: 'owner', label: 'Owner' },
                { value: 'admin', label: 'Admin' },
                { value: 'member', label: 'Member' },
                { value: 'viewer', label: 'Viewer' },
              ]}
            />
          </div>
        </section>

        {/* Overlays, Tabs, Dropdown, Tooltip, Toast */}
        <section className="rounded-[10px] border border-border bg-surface p-6 space-y-5">
          <h2 className="text-base font-semibold text-foreground">
            5. Overlays, Menus, Tabs, Tooltips &amp; Toasts
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            {/* Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="secondary">Open Dialog</Button>
              </DialogTrigger>
              <DialogContent
                title="Create new project"
                description="Projects scope workflows, tasks, and file attachments inside your active workspace."
              >
                <div className="space-y-4">
                  <Input label="Project Name" placeholder="Core Infrastructure" />
                  <div className="flex justify-end gap-2">
                    <DialogClose asChild>
                      <Button variant="ghost">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button
                        variant="primary"
                        onClick={() =>
                          toast({
                            title: 'Dialog confirmed',
                            description: 'Modal interaction verified.',
                            variant: 'success',
                          })
                        }
                      >
                        Save Project
                      </Button>
                    </DialogClose>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            {/* Drawer */}
            <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
              <DrawerTrigger asChild>
                <Button variant="secondary">Open Drawer</Button>
              </DrawerTrigger>
              <DrawerContent
                title="FLW-101 Details"
                description="Slide-over inspection panel with Esc & focus management"
              >
                <div className="space-y-4 text-sm text-muted-foreground">
                  <p>
                    Drawers preserve context on the board or table while inspecting
                    task comments, dependencies, and attachments.
                  </p>
                  <ProgressBar value={75} label="Subtask completion" />
                  <DrawerClose asChild>
                    <Button variant="primary" className="w-full">
                      Done Inspecting
                    </Button>
                  </DrawerClose>
                </div>
              </DrawerContent>
            </Drawer>

            {/* Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <span>Actions Menu</span>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Task Actions</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() =>
                    toast({ title: 'Copied task ID', description: 'FLW-101', variant: 'info' })
                  }
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Task ID
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  danger
                  onSelect={() =>
                    toast({
                      title: 'Archive requested',
                      description: 'Confirmation guard triggered.',
                      variant: 'warning',
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Archive Task
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Tooltip */}
            <Tooltip content="Press Ctrl+K / Cmd+K anywhere">
              <Button
                variant="outline"
                onClick={() => setCommandPaletteOpen(true)}
              >
                <Command className="h-3.5 w-3.5" />
                Command Palette
              </Button>
            </Tooltip>

            {/* Toasts */}
            <Button
              variant="ghost"
              onClick={() =>
                toast({
                  title: 'Success notification',
                  description: 'Changes synced across workspace.',
                  variant: 'success',
                })
              }
            >
              Toast: Success
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                toast({
                  title: 'Version conflict (409)',
                  description: 'Task was updated by another member.',
                  variant: 'danger',
                })
              }
            >
              Toast: Error
            </Button>
          </div>

          <Tabs defaultValue="overview" className="pt-2">
            <TabsList aria-label="Design system tabs">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="keyboard">Keyboard</TabsTrigger>
              <TabsTrigger value="skeletons">Skeletons</TabsTrigger>
            </TabsList>
            <TabsContent value="overview">
              <p className="text-xs text-muted-foreground">
                Tabs support Left/Right arrow navigation, Home/End keys, and soft violet focus rings.
              </p>
            </TabsContent>
            <TabsContent value="keyboard">
              <p className="text-xs text-muted-foreground">
                Every interactive primitive supports Tab order, Escape dismissal, and Enter/Space activation.
              </p>
            </TabsContent>
            <TabsContent value="skeletons">
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            </TabsContent>
          </Tabs>
        </section>

        {/* DataTable with Async States */}
        <section aria-labelledby="table-heading" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="table-heading" className="text-base font-semibold text-foreground">
                6. Dense Data Table &amp; Complete Async States
              </h2>
              <p className="text-xs text-muted-foreground">
                Toggle between populated, loading skeleton, empty, and error states.
              </p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Table state selector">
              {(['ready', 'loading', 'empty', 'error'] as const).map((mode) => (
                <Button
                  key={mode}
                  size="sm"
                  variant={tableMode === mode ? 'primary' : 'secondary'}
                  onClick={() => setTableMode(mode)}
                >
                  {mode[0]!.toUpperCase() + mode.slice(1)}
                </Button>
              ))}
            </div>
          </div>

          <DataTable
            data={tableMode === 'empty' ? [] : SAMPLE_TASKS}
            columns={columns}
            getRowKey={(row) => row.id}
            loading={tableMode === 'loading'}
            error={
              tableMode === 'error'
                ? 'Unable to load workspace tasks (HTTP 503). Check connectivity and retry.'
                : null
            }
            onRetry={() => setTableMode('ready')}
            emptyTitle="No tasks match this filter"
            emptyDescription="Create a task or clear active filters to view work items."
            emptyAction={
              <Button size="sm" variant="primary" onClick={() => setTableMode('ready')}>
                Reset View
              </Button>
            }
          />
        </section>
      </div>
    </AppShell>
  );
}
