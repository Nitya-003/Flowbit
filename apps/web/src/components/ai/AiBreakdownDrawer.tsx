import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  aiBreakdownRequestSchema,
  TASK_PRIORITIES,
  type TaskPriority,
} from '@flowbit/shared';
import { RefreshCw, Sparkles } from 'lucide-react';
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { aiApi, ApiClientError, projectApi, type AiBreakdownDraftDto } from '@/lib/api';

interface DraftItem extends AiBreakdownDraftDto {
  id: string;
  approved: boolean;
}

interface AiBreakdownDrawerProps {
  workspaceId: string;
  projectId: string;
  projectKey: string;
}

export function AiBreakdownDrawer({
  workspaceId,
  projectId,
  projectKey,
}: AiBreakdownDrawerProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [open, setOpen] = React.useState(false);
  const [goal, setGoal] = React.useState('');
  const [goalError, setGoalError] = React.useState<string | null>(null);
  const [drafts, setDrafts] = React.useState<DraftItem[]>([]);
  const [hasGenerated, setHasGenerated] = React.useState(false);

  const generateMutation = useMutation({
    mutationFn: (cleanGoal: string) =>
      aiApi.breakdown(workspaceId, projectId, cleanGoal),
    onSuccess: (res) => {
      setHasGenerated(true);
      setDrafts(
        res.tasks.map((t, idx) => ({
          ...t,
          id: `${Date.now()}-${idx}`,
          approved: true,
        })),
      );
    },
    onError: () => {
      setHasGenerated(true);
      setDrafts([]);
    },
  });

  const saveMutation = useMutation({
    mutationFn: (approvedTasks: AiBreakdownDraftDto[]) =>
      projectApi.bulkCreateTasks(workspaceId, projectId, approvedTasks),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspaceId, projectId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['project-tasks', workspaceId, projectId],
      });
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      toast({
        title: `Saved ${created.length} tasks`,
        description: `${created.map((t) => t.key).join(', ')} added to ${projectKey}.`,
        variant: 'success',
      });
      setOpen(false);
      setGoal('');
      setDrafts([]);
      setHasGenerated(false);
    },
    onError: (err) => {
      toast({
        title: 'Failed to save tasks',
        description: err instanceof ApiClientError ? err.message : 'Transaction rolled back.',
        variant: 'danger',
      });
    },
  });

  const handleGenerate = (e?: React.FormEvent) => {
    e?.preventDefault();
    setGoalError(null);
    const parsed = aiBreakdownRequestSchema.safeParse({ goal });
    if (!parsed.success) {
      setGoalError(parsed.error.issues[0]?.message ?? 'Enter a project goal.');
      return;
    }
    generateMutation.mutate(parsed.data.goal);
  };

  const approvedTasks = drafts.filter((d) => d.approved);

  const updateDraft = (id: string, patch: Partial<DraftItem>) => {
    setDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button variant="secondary" size="sm">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          Break down with AI
        </Button>
      </DrawerTrigger>
      <DrawerContent
        title="Break down with AI"
        description={`Describe a milestone goal for ${projectKey} and review suggested tasks before saving.`}
        className="max-w-[560px]"
      >
        <div className="space-y-5">
          <form onSubmit={handleGenerate} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="ai-breakdown-goal"
                className="text-xs font-medium text-foreground"
              >
                Project Goal
              </label>
              <textarea
                id="ai-breakdown-goal"
                rows={3}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Example: Launch SSO authentication, audit logging, and billing alerts for enterprise workspaces."
                className="w-full rounded-[10px] border border-border bg-elevated px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:shadow-focus"
              />
              {goalError && (
                <p className="text-xs text-danger" role="alert">
                  {goalError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={generateMutation.isPending}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {hasGenerated ? 'Regenerate' : 'Generate Tasks'}
              </Button>
              {hasGenerated && !generateMutation.isPending && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleGenerate()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </Button>
              )}
            </div>
          </form>

          {generateMutation.isPending && (
            <div className="space-y-3" role="status" aria-label="Generating draft tasks">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {generateMutation.isError && (
            <ErrorState
              title="AI breakdown failed"
              description={
                generateMutation.error instanceof ApiClientError
                  ? generateMutation.error.message
                  : 'Unable to generate task suggestions.'
              }
              onRetry={() => handleGenerate()}
              retryLabel="Regenerate"
            />
          )}

          {!generateMutation.isPending &&
            !generateMutation.isError &&
            hasGenerated &&
            drafts.length === 0 && (
              <EmptyState
                title="No draft tasks returned"
                description="Try refining your goal or click Regenerate."
                action={
                  <Button size="sm" variant="secondary" onClick={() => handleGenerate()}>
                    Regenerate
                  </Button>
                }
              />
            )}

          {!generateMutation.isPending && drafts.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {approvedTasks.length} of {drafts.length} tasks selected
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="hover:text-foreground"
                    onClick={() =>
                      setDrafts((prev) => prev.map((d) => ({ ...d, approved: true })))
                    }
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="hover:text-foreground"
                    onClick={() =>
                      setDrafts((prev) => prev.map((d) => ({ ...d, approved: false })))
                    }
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {drafts.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[10px] border border-border bg-elevated/60 p-4 space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        aria-label={`Approve ${item.title}`}
                        checked={item.approved}
                        onChange={(e) =>
                          updateDraft(item.id, { approved: e.target.checked })
                        }
                        className="mt-2 h-4 w-4 accent-[#7C3AED]"
                      />
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <Input
                          aria-label="Draft task title"
                          value={item.title}
                          onChange={(e) =>
                            updateDraft(item.id, { title: e.target.value })
                          }
                        />
                        <textarea
                          aria-label="Draft task description"
                          rows={2}
                          value={item.description}
                          onChange={(e) =>
                            updateDraft(item.id, { description: e.target.value })
                          }
                          className="w-full rounded-[10px] border border-border bg-surface px-3 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:shadow-focus"
                        />
                        <div className="grid grid-cols-2 gap-3">
                          <Select
                            aria-label="Draft priority"
                            value={item.priority}
                            onValueChange={(v) =>
                              updateDraft(item.id, { priority: v as TaskPriority })
                            }
                            options={TASK_PRIORITIES.map((p) => ({
                              value: p,
                              label: p[0]! + p.slice(1).toLowerCase(),
                            }))}
                          />
                          <Input
                            aria-label="Draft estimate"
                            type="number"
                            min={1}
                            max={40}
                            placeholder="Estimate (pts)"
                            value={item.estimate ?? ''}
                            onChange={(e) =>
                              updateDraft(item.id, {
                                estimate: e.target.value
                                  ? Math.max(1, Number(e.target.value))
                                  : null,
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={approvedTasks.length === 0}
                  loading={saveMutation.isPending}
                  onClick={() =>
                    saveMutation.mutate(
                      approvedTasks.map(({ title, description, priority, estimate }) => ({
                        title,
                        description,
                        priority,
                        estimate,
                      })),
                    )
                  }
                >
                  Save Approved Tasks ({approvedTasks.length})
                </Button>
              </div>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
