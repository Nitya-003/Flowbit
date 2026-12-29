import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Button, ErrorState, Input, Skeleton, useToast } from '@/components/ui';
import { ApiClientError, workspaceApi } from '@/lib/api';
import { AuthLayout } from './auth/AuthLayout';

export function AcceptInvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const initialToken = params.get('token') ?? '';
  const [token, setToken] = React.useState(initialToken);
  const [status, setStatus] = React.useState<'idle' | 'loading' | 'accepted' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [joinedSlug, setJoinedSlug] = React.useState<string | null>(null);

  const accept = async (rawToken: string) => {
    setStatus('loading');
    setErrorMsg(null);
    try {
      const ws = await workspaceApi.acceptInvitation(rawToken);
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setJoinedSlug(ws.slug);
      setStatus('accepted');
      toast({
        title: 'Invitation accepted',
        description: `Joined ${ws.name}.`,
        variant: 'success',
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to accept invitation.',
      );
    }
  };

  return (
    <AuthLayout
      title="Accept Workspace Invitation"
      subtitle="Join an existing Flowbit workspace with your invited email."
      footer={
        <Link to="/app" className="text-primary hover:underline font-medium">
          Back to Flowbit
        </Link>
      }
    >
      {status === 'loading' && (
        <div className="space-y-3" role="status">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {status === 'accepted' && joinedSlug && (
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <CheckCircle2 className="h-10 w-10 text-success" />
          <p className="text-sm font-medium text-foreground">
            You are now a member of the workspace.
          </p>
          <Button variant="primary" onClick={() => navigate(`/w/${joinedSlug}/projects`)}>
            Open Workspace
          </Button>
        </div>
      )}

      {(status === 'idle' || status === 'error') && (
        <div className="space-y-4">
          {status === 'error' && errorMsg && <ErrorState description={errorMsg} />}
          <Input
            label="Invitation Token"
            monospace
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste invitation token"
          />
          <Button
            variant="primary"
            className="w-full"
            disabled={!token.trim()}
            onClick={() => void accept(token.trim())}
          >
            Accept Invitation
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}
