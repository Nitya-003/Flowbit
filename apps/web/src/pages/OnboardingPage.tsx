import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { createWorkspaceSchema } from '@flowbit/shared';
import { ArrowRight, Building2, MailPlus } from 'lucide-react';
import { Button, ErrorState, FlowbitLogo, Input, useToast } from '@/components/ui';
import { ApiClientError, workspaceApi } from '@/lib/api';

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [name, setName] = React.useState('');
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = createWorkspaceSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid workspace name.');
      return;
    }

    setSubmitting(true);
    try {
      const ws = await workspaceApi.create(parsed.data);
      if (inviteEmail.trim()) {
        await workspaceApi.createInvitation(ws.id, {
          email: inviteEmail.trim(),
          role: 'MEMBER',
          expiresInDays: 7,
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast({
        title: 'Workspace ready',
        description: `${ws.name} has been created.`,
        variant: 'success',
      });
      navigate(`/w/${ws.slug}/projects`, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to complete onboarding.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <FlowbitLogo size="lg" />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground pt-2">
            Set up your workspace
          </h1>
          <p className="text-sm text-muted-foreground">
            Create a tenant-isolated workspace for your team and optionally send your first invite.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-[10px] border border-border bg-surface p-6 space-y-5 shadow-elevated"
        >
          {error && <ErrorState description={error} />}

          <Input
            label="Workspace Name"
            placeholder="Flowbit Engineering"
            leftIcon={<Building2 className="h-4 w-4" />}
            value={name}
            onChange={(e) => setName(e.target.value)}
            hint="You will be assigned the Owner role."
          />

          <Input
            label="Invite a Teammate (Optional)"
            type="email"
            placeholder="teammate@company.com"
            leftIcon={<MailPlus className="h-4 w-4" />}
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            hint="Sends a 7-day Member invitation."
          />

          <Button type="submit" variant="primary" className="w-full" loading={submitting}>
            <span>Create Workspace</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
