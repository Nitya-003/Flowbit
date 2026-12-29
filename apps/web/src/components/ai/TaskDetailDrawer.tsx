import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TASK_PRIORITIES, type TaskPriority, type WorkspaceRole } from '@flowbit/shared';
import {
  CheckCircle2,
  HelpCircle,
  ListChecks,
  MessageSquare,
  Send,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { Can, usePermission } from '@/components/auth/Can';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  Drawer,
  DrawerContent,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import {
  aiApi,
  ApiClientError,
  commentApi,
  projectApi,
  type AiCatchUpActionItemDto,
  type AiCatchUpDto,
  type AiSuggestAssigneesDto,
  type TaskDto,
} from '@/lib/api';

interface TaskDetailDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  projectId: string;
  workspaceRole: WorkspaceRole;
  task: TaskDto | null;
}

export function TaskDetailDrawer({
  open,
  onOpenChange,
  workspaceId,
  projectId,
  workspaceRole,
  task,
}: TaskDetailDrawerProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const canComment = usePermission(workspaceRole, 'comment:create');
  const canUpdateTask = usePermission(workspaceRole, 'task:update');

  const [commentBody, setCommentBody] = React.useState('');
  const [highlightedCommentId, setHighlightedCommentId] = React.useState<string | null>(
    null,
  );
  const [catchUpData, setCatchUpData] = React.useState<AiCatchUpDto | null>(null);
  const [assigneeData, setAssigneeData] = React.useState<AiSuggestAssigneesDto | null>(
    null,
  );

  // Explicit user confirmation state before creating task from action item
  const [pendingActionItem, setPendingActionItem] =
    React.useState<AiCatchUpActionItemDto | null>(null);
  const [confirmTitle, setConfirmTitle] = React.useState('');
  const [confirmPriority, setConfirmPriority] = React.useState<TaskPriority>('MEDIUM');

  React.useEffect(() => {
    setCatchUpData(null);
    setAssigneeData(null);
    setHighlightedCommentId(null);
  }, [task?.id]);

  const commentsQuery = useQuery({
    queryKey: ['task-comments', workspaceId, projectId, task?.id],
    queryFn: () => commentApi.list(workspaceId, projectId, task!.id),
    enabled: open && Boolean(task?.id),
  });

  const addCommentMutation = useMutation({
    mutationFn: (body: string) =>
      commentApi.create(workspaceId, projectId, task!.id, { body }),
    onSuccess: async () => {
      setCommentBody('');
      await queryClient.invalidateQueries({
        queryKey: ['task-comments', workspaceId, projectId, task?.id],
      });
      toast({ title: 'Comment posted', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Unable to post comment',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    },
  });

  const catchUpMutation = useMutation({
    mutationFn: () => aiApi.catchUpTask(workspaceId, projectId, task!.id),
    onSuccess: (data) => setCatchUpData(data),
  });

  const suggestAssigneesMutation = useMutation({
    mutationFn: () => aiApi.suggestAssignees(workspaceId, projectId, task!.id),
    onSuccess: (data) => setAssigneeData(data),
  });

  const assignMutation = useMutation({
    mutationFn: (userId: string) =>
      projectApi.updateTask(workspaceId, projectId, task!.id, {
        assigneeId: userId,
        expectedVersion: task!.version,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['project-tasks', workspaceId, projectId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspaceId, projectId],
      });
      toast({ title: 'Assignee updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Assignment failed',
        description: err instanceof ApiClientError ? err.message : 'Version conflict or error.',
        variant: 'danger',
      });
    },
  });

  const convertTaskMutation = useMutation({
    mutationFn: () =>
      projectApi.createTask(workspaceId, projectId, {
        title: confirmTitle,
        priority: confirmPriority,
        description: pendingActionItem
          ? `Follow-up from ${task?.key ?? 'task'} comment: ${pendingActionItem.text}`
          : undefined,
      }),
    onSuccess: async (created) => {
      setPendingActionItem(null);
      await queryClient.invalidateQueries({
        queryKey: ['project-tasks', workspaceId, projectId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['project-overview', workspaceId, projectId],
      });
      toast({
        title: 'Task created from action item',
        description: `${created.key}: ${created.title}`,
        variant: 'success',
      });
    },
  });

  const jumpToComment = (commentId: string) => {
    setHighlightedCommentId(commentId);
    const el = document.getElementById(`comment-${commentId}`);
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  const openConvertConfirm = (item: AiCatchUpActionItemDto) => {
    setPendingActionItem(item);
    setConfirmTitle(item.suggestedTitle);
    setConfirmPriority(item.suggestedPriority);
  };

  const comments = commentsQuery.data ?? [];

  return (
    <>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          title={task ? `${task.key} — ${task.title}` : 'Task Details'}
          description={
            task
              ? `Priority: ${task.priority}${task.estimate ? ` · ${task.estimate} pts` : ''} · v${task.version}`
              : undefined
          }
          className="max-w-[580px]"
        >
          {task && (
            <div className="space-y-6">
              {task.description && (
                <p className="rounded-[10px] border border-border bg-elevated/50 p-3 text-xs leading-5 text-muted-foreground">
                  {task.description}
                </p>
              )}

              {/* Suggest Assignees */}
              <section className="space-y-3 rounded-[10px] border border-border bg-elevated/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                      Assignee Suggestions
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Ranked from open workload &amp; similar past tasks. Never auto-assigned.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={suggestAssigneesMutation.isPending}
                    onClick={() => suggestAssigneesMutation.mutate()}
                  >
                    <UserPlus className="h-3.5 w-3.5 text-primary" />
                    Suggest Assignees
                  </Button>
                </div>

                {suggestAssigneesMutation.isError && (
                  <ErrorState
                    description={
                      suggestAssigneesMutation.error instanceof ApiClientError
                        ? suggestAssigneesMutation.error.message
                        : 'Unable to suggest assignees.'
                    }
                    onRetry={() => suggestAssigneesMutation.mutate()}
                  />
                )}

                {assigneeData && assigneeData.suggestions.length === 0 && (
                  <EmptyState
                    title="No eligible assignees"
                    description="Add workspace members with Member or Admin role first."
                  />
                )}

                {assigneeData && assigneeData.suggestions.length > 0 && (
                  <div className="space-y-2">
                    {assigneeData.suggestions.map((cand) => (
                      <div
                        key={cand.userId}
                        className="flex items-start justify-between gap-3 rounded-[8px] border border-border bg-surface p-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              {cand.name}
                            </span>
                            <Badge variant="muted">
                              {cand.openTaskCount} open tasks
                            </Badge>
                            {cand.similarTaskKeys.map((k) => (
                              <span
                                key={k}
                                className="font-mono text-[10px] text-cyan rounded border border-cyan/30 bg-cyan/10 px-1.5 py-0.5"
                              >
                                {k}
                              </span>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">{cand.why}</p>
                        </div>

                        {canUpdateTask && (
                          <Button
                            size="sm"
                            variant={task.assigneeId === cand.userId ? 'secondary' : 'primary'}
                            disabled={task.assigneeId === cand.userId}
                            loading={assignMutation.isPending}
                            onClick={() => assignMutation.mutate(cand.userId)}
                          >
                            {task.assigneeId === cand.userId ? 'Assigned' : 'Assign'}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Catch Me Up */}
              <section className="space-y-3 rounded-[10px] border border-border bg-elevated/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                      Thread Summary
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Decisions, open questions, and action items linked to source comments.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={catchUpMutation.isPending}
                    onClick={() => catchUpMutation.mutate()}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Catch me up
                  </Button>
                </div>

                {catchUpMutation.isPending && (
                  <div className="space-y-2" role="status" aria-label="Summarizing thread">
                    <Skeleton className="h-14 w-full" />
                    <Skeleton className="h-14 w-full" />
                  </div>
                )}

                {catchUpMutation.isError && (
                  <ErrorState
                    description={
                      catchUpMutation.error instanceof ApiClientError
                        ? catchUpMutation.error.message
                        : 'Unable to summarize comment thread.'
                    }
                    onRetry={() => catchUpMutation.mutate()}
                  />
                )}

                {catchUpData && !catchUpMutation.isPending && (
                  catchUpData.commentCount === 0 ? (
                    <EmptyState
                      title="No comments to catch up on"
                      description="Post comments below to build a discussion thread."
                    />
                  ) : (
                    <div className="space-y-4">
                      {catchUpData.decisions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-success">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Decisions
                          </div>
                          {catchUpData.decisions.map((d, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 rounded-[8px] border border-border bg-surface px-3 py-2 text-xs"
                            >
                              <span className="text-foreground">{d.text}</span>
                              <button
                                type="button"
                                onClick={() => jumpToComment(d.sourceCommentId)}
                                className="shrink-0 font-mono text-[11px] text-primary hover:underline"
                              >
                                {d.authorName}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {catchUpData.openQuestions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                            <HelpCircle className="h-3.5 w-3.5" />
                            Open Questions
                          </div>
                          {catchUpData.openQuestions.map((q, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 rounded-[8px] border border-border bg-surface px-3 py-2 text-xs"
                            >
                              <span className="text-foreground">{q.text}</span>
                              <button
                                type="button"
                                onClick={() => jumpToComment(q.sourceCommentId)}
                                className="shrink-0 font-mono text-[11px] text-primary hover:underline"
                              >
                                {q.authorName}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {catchUpData.actionItems.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan">
                            <ListChecks className="h-3.5 w-3.5" />
                            Action Items
                          </div>
                          {catchUpData.actionItems.map((act, idx) => (
                            <div
                              key={idx}
                              className="flex flex-col gap-2 rounded-[8px] border border-border bg-surface px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="space-y-0.5">
                                <div className="text-foreground">{act.text}</div>
                                <button
                                  type="button"
                                  onClick={() => jumpToComment(act.sourceCommentId)}
                                  className="font-mono text-[11px] text-primary hover:underline"
                                >
                                  Source: {act.authorName}
                                </button>
                              </div>
                              <Can role={workspaceRole} permission="task:create">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openConvertConfirm(act)}
                                >
                                  Turn into task
                                </Button>
                              </Can>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                )}
              </section>

              {/* Comment Thread */}
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
                  <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                  Comments ({comments.length})
                </div>

                {commentsQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : commentsQuery.isError ? (
                  <ErrorState
                    description="Unable to load comments."
                    onRetry={() => void commentsQuery.refetch()}
                  />
                ) : comments.length === 0 ? (
                  <EmptyState
                    title="No comments yet"
                    description="Start the thread below."
                  />
                ) : (
                  <div className="space-y-2">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        id={`comment-${c.id}`}
                        className={`rounded-[10px] border p-3 text-xs transition-colors ${
                          highlightedCommentId === c.id
                            ? 'border-primary bg-primary/10'
                            : 'border-border bg-elevated/40'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{c.authorName}</span>
                          <span>{new Date(c.createdAt).toLocaleString()}</span>
                        </div>
                        <p className="mt-1.5 leading-5 text-foreground">{c.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                {canComment && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (commentBody.trim()) {
                        addCommentMutation.mutate(commentBody.trim());
                      }
                    }}
                    className="flex gap-2 pt-2"
                  >
                    <Input
                      aria-label="Add a comment"
                      placeholder="Write a comment..."
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={addCommentMutation.isPending}
                      disabled={!commentBody.trim()}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Post
                    </Button>
                  </form>
                )}
              </section>
            </div>
          )}
        </DrawerContent>
      </Drawer>

      {/* Explicit Confirmation Dialog before creating task from Catch Me Up action item */}
      <Dialog
        open={Boolean(pendingActionItem)}
        onOpenChange={(next) => {
          if (!next) setPendingActionItem(null);
        }}
      >
        <DialogContent
          title="Confirm new task"
          description="Review and confirm details before saving this action item as a project task."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (confirmTitle.trim().length >= 2) {
                convertTaskMutation.mutate();
              }
            }}
            className="space-y-4"
          >
            <Input
              label="Task Title"
              value={confirmTitle}
              onChange={(e) => setConfirmTitle(e.target.value)}
            />
            <Select
              label="Priority"
              value={confirmPriority}
              onValueChange={(v) => setConfirmPriority(v as TaskPriority)}
              options={TASK_PRIORITIES.map((p) => ({
                value: p,
                label: p[0]! + p.slice(1).toLowerCase(),
              }))}
            />
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button
                type="submit"
                variant="primary"
                loading={convertTaskMutation.isPending}
              >
                Confirm &amp; Create Task
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
