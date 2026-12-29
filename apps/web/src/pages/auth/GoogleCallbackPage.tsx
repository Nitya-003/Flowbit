import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorState, Skeleton } from '@/components/ui';
import { useAuthStore } from '@/stores/auth-store';
import { AuthLayout } from './AuthLayout';

export function GoogleCallbackPage() {
  const navigate = useNavigate();
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    (async () => {
      const token = await refreshAccessToken();
      if (!active) return;
      if (token) {
        navigate('/app', { replace: true });
      } else {
        setError('Google sign-in session could not be verified. Please try again.');
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshAccessToken, navigate]);

  return (
    <AuthLayout title="Completing Google Sign-In" subtitle="Restoring your Flowbit session...">
      {error ? (
        <ErrorState description={error} onRetry={() => navigate('/login')} retryLabel="Back to Sign In" />
      ) : (
        <div className="space-y-3" role="status" aria-label="Signing in">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
    </AuthLayout>
  );
}
