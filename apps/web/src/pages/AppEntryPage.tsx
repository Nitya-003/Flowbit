import * as React from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '@/components/ui';
import { workspaceApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

export function AppEntryPage() {
  const { user, initialized, bootstrap } = useAuthStore();

  React.useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const workspacesQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => workspaceApi.list(),
    enabled: Boolean(user),
  });

  if (!initialized) {
    return (
      <div className="min-h-screen bg-background p-6 space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (workspacesQuery.isLoading) {
    return (
      <div className="min-h-screen bg-background p-6 space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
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
              : 'Unable to load workspaces.'
          }
          onRetry={() => void workspacesQuery.refetch()}
        />
      </div>
    );
  }

  const first = workspacesQuery.data?.[0];
  if (!first) {
    return <Navigate to="/onboarding" replace />;
  }

  return <Navigate to={`/w/${first.slug}/projects`} replace />;
}
