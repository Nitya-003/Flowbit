import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Link2Off, ShieldAlert } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui';
import { aiApi, ApiClientError, type AiRiskAnalysisDto } from '@/lib/api';

interface AiRiskPanelProps {
  workspaceId: string;
  projectId: string;
  onSelectTask: (taskId: string) => void;
}

function riskReasonBadge(reason: string) {
  switch (reason) {
    case 'NEAR_DUE_DATE':
      return (
        <Badge variant="warning" icon={<Clock className="h-3 w-3" />}>
          Near Due Date
        </Badge>
      );
    case 'BLOCKED':
      return (
        <Badge variant="danger" icon={<Link2Off className="h-3 w-3" />}>
          Blocked
        </Badge>
      );
    case 'NO_RECENT_ACTIVITY':
      return (
        <Badge variant="muted" icon={<AlertTriangle className="h-3 w-3" />}>
          No Recent Activity
        </Badge>
      );
    default:
      return <Badge variant="muted">{reason}</Badge>;
  }
}

export function AiRiskPanel({
  workspaceId,
  projectId,
  onSelectTask,
}: AiRiskPanelProps) {
  const [analysis, setAnalysis] = React.useState<AiRiskAnalysisDto | null>(null);

  const scanMutation = useMutation({
    mutationFn: () => aiApi.riskAnalysis(workspaceId, projectId),
    onSuccess: (data) => setAnalysis(data),
  });

  return (
    <section className="rounded-[10px] border border-border bg-surface p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
            Tasks at Risk
          </h2>
          <p className="text-xs text-muted-foreground">
            Flagged by deterministic rules (near due date, blocked, or stale); AI explains each risk in one line.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          loading={scanMutation.isPending}
          onClick={() => scanMutation.mutate()}
        >
          {analysis ? 'Re-scan Risks' : 'Scan Tasks at Risk'}
        </Button>
      </div>

      {scanMutation.isPending && (
        <div className="space-y-2" role="status" aria-label="Scanning tasks at risk">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {scanMutation.isError && (
        <ErrorState
          description={
            scanMutation.error instanceof ApiClientError
              ? scanMutation.error.message
              : 'Unable to analyze task risks.'
          }
          onRetry={() => scanMutation.mutate()}
        />
      )}

      {!scanMutation.isPending && !scanMutation.isError && !analysis && (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="Run a risk scan"
          description="Check incomplete tasks against due dates, active blockers, and recent activity."
        />
      )}

      {!scanMutation.isPending &&
        !scanMutation.isError &&
        analysis &&
        analysis.tasks.length === 0 && (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5 text-success" />}
            title="No tasks currently at risk"
            description={`Scanned ${analysis.scannedCount} active tasks and none matched risk rules.`}
          />
        )}

      {!scanMutation.isPending &&
        !scanMutation.isError &&
        analysis &&
        analysis.tasks.length > 0 && (
          <div className="space-y-2">
            {analysis.tasks.map((item) => (
              <div
                key={item.taskId}
                className="flex flex-col gap-2 rounded-[10px] border border-border bg-elevated/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTask(item.taskId)}
                      className="font-mono text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:shadow-focus rounded"
                    >
                      {item.key}
                    </button>
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.title}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.oneLineReason}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {item.riskReasons.map((reason) => (
                    <span key={reason}>{riskReasonBadge(reason)}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
    </section>
  );
}
