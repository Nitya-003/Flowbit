import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { aiSummarizeProjectRequestSchema } from '@flowbit/shared';
import { Check, Copy, FileText, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  ErrorState,
  Input,
  Skeleton,
  useToast,
} from '@/components/ui';
import { aiApi, ApiClientError, type AiProjectSummaryDto } from '@/lib/api';

interface AiSummarizeDrawerProps {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  onSelectTask?: (taskId: string) => void;
}

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
}

export function AiSummarizeDrawer({
  workspaceId,
  projectId,
  projectKey,
  onSelectTask,
}: AiSummarizeDrawerProps) {
  const { toast } = useToast();
  const initial = React.useMemo(defaultRange, []);
  const [open, setOpen] = React.useState(false);
  const [fromDate, setFromDate] = React.useState(initial.fromDate);
  const [toDate, setToDate] = React.useState(initial.toDate);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<AiProjectSummaryDto | null>(null);
  const [copied, setCopied] = React.useState(false);

  const summarizeMutation = useMutation({
    mutationFn: (range: { fromDate: string; toDate: string }) =>
      aiApi.summarizeProject(workspaceId, projectId, range),
    onSuccess: (data) => {
      setResult(data);
    },
  });

  const handleGenerate = (e?: React.FormEvent) => {
    e?.preventDefault();
    setValidationError(null);
    const parsed = aiSummarizeProjectRequestSchema.safeParse({ fromDate, toDate });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid date range.');
      return;
    }
    summarizeMutation.mutate(parsed.data);
  };

  const handleCopy = async () => {
    if (!result) return;
    const text = [
      `${projectKey} Summary (${fromDate} to ${toDate})`,
      `Completed: ${result.counts.completedCount} | In Progress: ${result.counts.inProgressCount} | Overdue: ${result.counts.overdueCount} | Blocked: ${result.counts.blockedCount}`,
      '',
      result.summary,
    ].join('\n');
    await navigator.clipboard?.writeText(text);
    setCopied(true);
    toast({ title: 'Summary copied to clipboard', variant: 'success' });
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button variant="secondary" size="sm">
          <FileText className="h-3.5 w-3.5 text-cyan" />
          Summarize project
        </Button>
      </DrawerTrigger>
      <DrawerContent
        title="Summarize project"
        description="Counts are computed from live database queries; AI writes a narrative strictly from those facts."
        className="max-w-[540px]"
      >
        <div className="space-y-5">
          <form onSubmit={handleGenerate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="From Date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <Input
                label="To Date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            {validationError && (
              <p className="text-xs text-danger" role="alert">
                {validationError}
              </p>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={summarizeMutation.isPending}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {result ? 'Regenerate Summary' : 'Generate Summary'}
            </Button>
          </form>

          {summarizeMutation.isPending && (
            <div className="space-y-3" role="status" aria-label="Summarizing project">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}

          {summarizeMutation.isError && (
            <ErrorState
              description={
                summarizeMutation.error instanceof ApiClientError
                  ? summarizeMutation.error.message
                  : 'Unable to summarize project.'
              }
              onRetry={() => handleGenerate()}
              retryLabel="Retry"
            />
          )}

          {result && !summarizeMutation.isPending && (
            <div className="space-y-4 rounded-[10px] border border-border bg-elevated/60 p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-[8px] border border-border bg-surface p-2.5">
                  <div className="text-[11px] text-muted-foreground">Completed</div>
                  <div className="font-mono text-lg font-semibold text-success">
                    {result.counts.completedCount}
                  </div>
                </div>
                <div className="rounded-[8px] border border-border bg-surface p-2.5">
                  <div className="text-[11px] text-muted-foreground">In Progress</div>
                  <div className="font-mono text-lg font-semibold text-primary">
                    {result.counts.inProgressCount}
                  </div>
                </div>
                <div className="rounded-[8px] border border-border bg-surface p-2.5">
                  <div className="text-[11px] text-muted-foreground">Overdue</div>
                  <div className="font-mono text-lg font-semibold text-warning">
                    {result.counts.overdueCount}
                  </div>
                </div>
                <div className="rounded-[8px] border border-border bg-surface p-2.5">
                  <div className="text-[11px] text-muted-foreground">Blocked</div>
                  <div className="font-mono text-lg font-semibold text-danger">
                    {result.counts.blockedCount}
                  </div>
                </div>
              </div>

              <p className="text-sm leading-6 text-foreground">{result.summary}</p>

              {result.highlights.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
                  {result.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}

              {result.mentionedTasks.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-medium text-muted-foreground">
                    Mentioned Tasks
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.mentionedTasks.map((mt) => (
                      <button
                        key={mt.taskId}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onSelectTask?.(mt.taskId);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-2.5 py-1 text-xs hover:border-primary/60 focus-visible:outline-none focus-visible:shadow-focus"
                      >
                        <span className="font-mono text-primary">{mt.key}</span>
                        <span className="truncate max-w-[180px] text-foreground">
                          {mt.title}
                        </span>
                        <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
                          {mt.statusName}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  Generated {new Date(result.generatedAt).toLocaleString()}
                </span>
                <Button size="sm" variant="secondary" onClick={() => void handleCopy()}>
                  {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
