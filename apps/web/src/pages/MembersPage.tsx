import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInvitationSchema,
  WORKSPACE_ROLES,
  type WorkspaceRole,
} from '@flowbit/shared';
import {
  Ban,
  Crown,
  MailPlus,
  Shield,
  Trash2,
  UserCheck,
  Eye,
} from 'lucide-react';
import { Can, usePermission } from '@/components/auth/Can';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Input,
  Select,
  useToast,
  type DataColumn,
} from '@/components/ui';
import {
  ApiClientError,
  workspaceApi,
  type InvitationDto,
  type MemberDto,
  type WorkspaceDto,
} from '@/lib/api';

function roleBadge(role: WorkspaceRole) {
  switch (role) {
    case 'OWNER':
      return (
        <Badge variant="primary" icon={<Crown className="h-3 w-3" />}>
          Owner
        </Badge>
      );
    case 'ADMIN':
      return (
        <Badge variant="cyan" icon={<Shield className="h-3 w-3" />}>
          Admin
        </Badge>
      );
    case 'MEMBER':
      return (
        <Badge variant="success" icon={<UserCheck className="h-3 w-3" />}>
          Member
        </Badge>
      );
    case 'VIEWER':
      return (
        <Badge variant="muted" icon={<Eye className="h-3 w-3" />}>
          Viewer
        </Badge>
      );
  }
}

function inviteStatusBadge(status: InvitationDto['status']) {
  switch (status) {
    case 'PENDING':
      return <Badge variant="warning">Pending</Badge>;
    case 'ACCEPTED':
      return <Badge variant="success">Accepted</Badge>;
    case 'EXPIRED':
      return <Badge variant="danger">Expired</Badge>;
    case 'REVOKED':
      return <Badge variant="muted">Revoked</Badge>;
  }
}

function MembersContent({ workspace }: { workspace: WorkspaceDto }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canInvite = usePermission(workspace.role, 'member:invite');
  const canUpdateRole = usePermission(workspace.role, 'member:update_role');
  const canRemove = usePermission(workspace.role, 'member:remove');

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<WorkspaceRole>('MEMBER');
  const [inviteDays, setInviteDays] = React.useState('7');
  const [inviteError, setInviteError] = React.useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: ['workspace-members', workspace.id],
    queryFn: () => workspaceApi.listMembers(workspace.id),
  });

  const invitationsQuery = useQuery({
    queryKey: ['workspace-invitations', workspace.id],
    queryFn: () => workspaceApi.listInvitations(workspace.id),
    enabled: canInvite,
  });

  const inviteMutation = useMutation({
    mutationFn: (body: { email: string; role: WorkspaceRole; expiresInDays: number }) =>
      workspaceApi.createInvitation(workspace.id, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['workspace-invitations', workspace.id],
      });
      setInviteEmail('');
      setInviteOpen(false);
      toast({
        title: 'Invitation sent',
        description: 'Invitation email has been queued with expiry.',
        variant: 'success',
      });
    },
    onError: (err) => {
      setInviteError(err instanceof ApiClientError ? err.message : 'Failed to invite.');
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      workspaceApi.updateMemberRole(workspace.id, userId, role),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['workspace-members', workspace.id],
      });
      toast({ title: 'Role updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Role update failed',
        description: err instanceof ApiClientError ? err.message : 'Action rejected.',
        variant: 'danger',
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => workspaceApi.removeMember(workspace.id, userId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['workspace-members', workspace.id],
      });
      toast({ title: 'Member removed', variant: 'info' });
    },
    onError: (err) => {
      toast({
        title: 'Unable to remove member',
        description: err instanceof ApiClientError ? err.message : 'Action rejected.',
        variant: 'danger',
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) =>
      workspaceApi.revokeInvitation(workspace.id, invitationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['workspace-invitations', workspace.id],
      });
      toast({ title: 'Invitation revoked', variant: 'info' });
    },
  });

  const memberColumns: DataColumn<MemberDto>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (m) => (
        <div>
          <div className="font-medium text-foreground">{m.name}</div>
          <div className="text-xs text-muted-foreground">{m.email}</div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (m) =>
        canUpdateRole ? (
          <div className="w-36">
            <Select
              aria-label={`Role for ${m.name}`}
              value={m.role}
              onValueChange={(next) =>
                roleMutation.mutate({ userId: m.userId, role: next as WorkspaceRole })
              }
              options={WORKSPACE_ROLES.map((r) => ({
                value: r,
                label: r[0]! + r.slice(1).toLowerCase(),
                disabled: r === 'OWNER' && workspace.role !== 'OWNER',
              }))}
            />
          </div>
        ) : (
          roleBadge(m.role)
        ),
    },
    {
      key: 'joined',
      header: 'Joined',
      render: (m) => (
        <span className="text-xs text-muted-foreground">
          {new Date(m.joinedAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (m) =>
        canRemove ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${m.name}`}
            onClick={() => removeMutation.mutate(m.userId)}
          >
            <Trash2 className="h-4 w-4 text-danger" />
          </Button>
        ) : null,
    },
  ];

  const inviteColumns: DataColumn<InvitationDto>[] = [
    {
      key: 'email',
      header: 'Email',
      render: (inv) => <span className="font-medium text-foreground">{inv.email}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (inv) => roleBadge(inv.role),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => inviteStatusBadge(inv.status),
    },
    {
      key: 'expires',
      header: 'Expires',
      render: (inv) => (
        <span className="text-xs text-muted-foreground">
          {new Date(inv.expiresAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (inv) =>
        inv.status === 'PENDING' ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => revokeMutation.mutate(inv.id)}
          >
            <Ban className="h-3.5 w-3.5" />
            Revoke
          </Button>
        ) : null,
    },
  ];

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    const parsed = createInvitationSchema.safeParse({
      email: inviteEmail,
      role: inviteRole,
      expiresInDays: Number(inviteDays) || 7,
    });
    if (!parsed.success) {
      setInviteError(parsed.error.issues[0]?.message ?? 'Invalid invitation.');
      return;
    }
    inviteMutation.mutate(parsed.data);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Members &amp; Invitations</h1>
          <p className="text-xs text-muted-foreground">
            Server-enforced RBAC across Owner, Admin, Member, and Viewer roles.
          </p>
        </div>

        <Can role={workspace.role} permission="member:invite">
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button variant="primary">
                <MailPlus className="h-4 w-4" />
                Invite Member
              </Button>
            </DialogTrigger>
            <DialogContent
              title="Invite team member"
              description="Invitations expire automatically after the selected number of days."
            >
              <form onSubmit={handleInviteSubmit} className="space-y-4">
                <Input
                  label="Email Address"
                  type="email"
                  placeholder="engineer@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  error={inviteError ?? undefined}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select
                    label="Role"
                    value={inviteRole}
                    onValueChange={(v) => setInviteRole(v as WorkspaceRole)}
                    options={WORKSPACE_ROLES.filter(
                      (r) => r !== 'OWNER' || workspace.role === 'OWNER',
                    ).map((r) => ({
                      value: r,
                      label: r[0]! + r.slice(1).toLowerCase(),
                    }))}
                  />
                  <Select
                    label="Expires In"
                    value={inviteDays}
                    onValueChange={setInviteDays}
                    options={[
                      { value: '1', label: '1 day' },
                      { value: '7', label: '7 days' },
                      { value: '14', label: '14 days' },
                      { value: '30', label: '30 days' },
                    ]}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <DialogClose asChild>
                    <Button variant="ghost">Cancel</Button>
                  </DialogClose>
                  <Button
                    type="submit"
                    variant="primary"
                    loading={inviteMutation.isPending}
                  >
                    Send Invitation
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </Can>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Workspace Members</h2>
        <DataTable
          data={membersQuery.data ?? []}
          columns={memberColumns}
          getRowKey={(m) => m.id}
          loading={membersQuery.isLoading}
          error={membersQuery.error instanceof Error ? membersQuery.error.message : null}
          onRetry={() => void membersQuery.refetch()}
          emptyTitle="No members yet"
          emptyDescription="Invite teammates to collaborate in this workspace."
        />
      </section>

      <Can role={workspace.role} permission="member:invite">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Email Invitations</h2>
          <DataTable
            data={invitationsQuery.data ?? []}
            columns={inviteColumns}
            getRowKey={(inv) => inv.id}
            loading={invitationsQuery.isLoading}
            error={
              invitationsQuery.error instanceof Error
                ? invitationsQuery.error.message
                : null
            }
            onRetry={() => void invitationsQuery.refetch()}
            emptyTitle="No invitations sent"
            emptyDescription="Pending, accepted, expired, and revoked invitations appear here."
          />
        </section>
      </Can>
    </div>
  );
}

export function MembersPage() {
  return (
    <WorkspaceShell breadcrumbs={[{ label: 'Members & Invitations' }]}>
      {({ workspace }) => <MembersContent workspace={workspace} />}
    </WorkspaceShell>
  );
}
