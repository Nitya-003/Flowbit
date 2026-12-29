import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { verifyEmailSchema } from '@flowbit/shared';
import { CheckCircle2 } from 'lucide-react';
import { Button, ErrorState, Input, Skeleton } from '@/components/ui';
import { ApiClientError, authApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { AuthLayout } from './AuthLayout';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const tokenParam = params.get('token') ?? '';
  const setUser = useAuthStore((s) => s.setUser);

  const [token, setToken] = React.useState(tokenParam);
  const [status, setStatus] = React.useState<'idle' | 'loading' | 'verified' | 'error'>(
    tokenParam ? 'loading' : 'idle',
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const submitVerification = React.useCallback(
    async (rawToken: string) => {
      const parsed = verifyEmailSchema.safeParse({ token: rawToken });
      if (!parsed.success) {
        setStatus('error');
        setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid verification token.');
        return;
      }
      setStatus('loading');
      setErrorMsg(null);
      try {
        const user = await authApi.verifyEmail(parsed.data.token);
        setUser(user);
        setStatus('verified');
      } catch (err) {
        setStatus('error');
        setErrorMsg(
          err instanceof ApiClientError ? err.message : 'Verification failed.',
        );
      }
    },
    [setUser],
  );

  React.useEffect(() => {
    if (tokenParam) {
      void submitVerification(tokenParam);
    }
  }, [tokenParam, submitVerification]);

  return (
    <AuthLayout
      title="Verify your email"
      subtitle="Confirm your email address to secure your Flowbit account."
      footer={
        <Link to="/app" className="text-primary hover:underline font-medium">
          Back to Flowbit
        </Link>
      }
    >
      {status === 'loading' && (
        <div className="space-y-3" role="status" aria-label="Verifying email">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {status === 'verified' && (
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <CheckCircle2 className="h-10 w-10 text-success" />
          <p className="text-sm font-medium text-foreground">
            Your email address is verified.
          </p>
          <Button asChild variant="primary">
            <Link to="/app">Continue to Workspace</Link>
          </Button>
        </div>
      )}

      {(status === 'idle' || status === 'error') && (
        <div className="space-y-4">
          {status === 'error' && errorMsg && (
            <ErrorState title="Verification failed" description={errorMsg} />
          )}
          <Input
            label="Verification Token"
            monospace
            placeholder="Paste verification token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <Button
            variant="primary"
            className="w-full"
            onClick={() => void submitVerification(token)}
          >
            Verify Email
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}
