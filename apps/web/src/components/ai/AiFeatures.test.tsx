import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AiBreakdownDrawer } from '@/components/ai/AiBreakdownDrawer';
import { AiRiskPanel } from '@/components/ai/AiRiskPanel';
import { AiSummarizeDrawer } from '@/components/ai/AiSummarizeDrawer';
import { TaskDetailDrawer } from '@/components/ai/TaskDetailDrawer';
import { ToastProvider, TooltipProvider } from '@/components/ui';

function withProviders(ui: React.ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter>{ui}</MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MotionConfig>,
  );
}

describe('AI Project & Task Flows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports Break down with AI: error -> regenerate, edit draft, uncheck, and save approved in one transaction', async () => {
    const user = userEvent.setup();
    let breakdownAttempt = 0;
    let bulkBody: unknown = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/ai/breakdown')) {
        breakdownAttempt += 1;
        if (breakdownAttempt === 1) {
          return new Response(
            JSON.stringify({
              error: {
                code: 'AI_INVALID_OUTPUT',
                message: 'AI output was not valid JSON.',
                requestId: 'req_1',
                timestamp: '2026-12-30T00:00:00Z',
                path: url,
              },
            }),
            { status: 502 },
          );
        }
        return new Response(
          JSON.stringify({
            tasks: [
              { title: 'Task One', description: 'Desc 1', priority: 'HIGH', estimate: 3 },
              { title: 'Task Two', description: 'Desc 2', priority: 'MEDIUM', estimate: 2 },
              { title: 'Task Three', description: 'Desc 3', priority: 'LOW', estimate: 1 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/tasks/bulk')) {
        bulkBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify([
            {
              id: 't1',
              workspaceId: 'ws1',
              projectId: 'p1',
              statusId: 's1',
              assigneeId: null,
              number: 1,
              key: 'FLW-1',
              title: 'Task One Edited',
              description: 'Desc 1',
              priority: 'HIGH',
              estimate: 3,
              position: 'a1',
              version: 1,
              dueAt: null,
              createdAt: '2026-12-30T00:00:00Z',
            },
            {
              id: 't3',
              workspaceId: 'ws1',
              projectId: 'p1',
              statusId: 's1',
              assigneeId: null,
              number: 2,
              key: 'FLW-2',
              title: 'Task Three',
              description: 'Desc 3',
              priority: 'LOW',
              estimate: 1,
              position: 'a2',
              version: 1,
              dueAt: null,
              createdAt: '2026-12-30T00:00:00Z',
            },
          ]),
          { status: 201 },
        );
      }
      return new Response(null, { status: 404 });
    });

    withProviders(
      <AiBreakdownDrawer workspaceId="ws1" projectId="p1" projectKey="FLW" />,
    );

    await user.click(screen.getByRole('button', { name: /break down with ai/i }));
    await user.type(screen.getByLabelText(/project goal/i), 'Launch SSO and audit trails');
    await user.click(screen.getByRole('button', { name: /generate tasks/i }));

    expect(await screen.findByText(/ai output was not valid json/i)).toBeInTheDocument();

    // Regenerate succeeds
    const regenerateButtons = screen.getAllByRole('button', { name: /regenerate/i });
    await user.click(regenerateButtons[0]!);

    expect(await screen.findByDisplayValue('Task One')).toBeInTheDocument();

    // Edit first title & uncheck second task
    const titleInput = screen.getByDisplayValue('Task One');
    await user.clear(titleInput);
    await user.type(titleInput, 'Task One Edited');
    await user.click(screen.getByRole('checkbox', { name: /approve task two/i }));

    await user.click(screen.getByRole('button', { name: /save approved tasks \(2\)/i }));

    expect(await screen.findByText(/saved 2 tasks/i)).toBeInTheDocument();
    expect(bulkBody).toEqual({
      tasks: [
        {
          title: 'Task One Edited',
          description: 'Desc 1',
          priority: 'HIGH',
          estimate: 3,
        },
        {
          title: 'Task Three',
          description: 'Desc 3',
          priority: 'LOW',
          estimate: 1,
        },
      ],
    });
  });

  it('summarizes project with Python counts, linked tasks, timestamp, and copy', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          summary: 'FLW-1 completed and FLW-2 is blocked.',
          highlights: ['1 completed'],
          counts: {
            completedCount: 1,
            inProgressCount: 2,
            overdueCount: 1,
            blockedCount: 1,
          },
          mentionedTasks: [
            { taskId: 't1', key: 'FLW-1', title: 'Auth API', statusName: 'Done' },
          ],
          generatedAt: '2026-12-30T10:00:00Z',
        }),
        { status: 200 },
      ),
    );

    const onSelectTask = vi.fn();
    withProviders(
      <AiSummarizeDrawer
        workspaceId="ws1"
        projectId="p1"
        projectKey="FLW"
        onSelectTask={onSelectTask}
      />,
    );

    await user.click(screen.getByRole('button', { name: /summarize project/i }));
    await user.click(screen.getByRole('button', { name: /generate summary/i }));

    expect(await screen.findByText(/flw-1 completed/i)).toBeInTheDocument();
    expect(screen.getByText(/generated/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /copy/i }));
    expect(writeText).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /flw-1/i }));
    expect(onSelectTask).toHaveBeenCalledWith('t1');
  });

  it('renders Catch me up with source comment links and requires confirmation before creating a task, plus Suggest Assignees', async () => {
    const user = userEvent.setup();
    let createdTaskCalls = 0;
    let assignCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/comments')) {
        return new Response(
          JSON.stringify([
            {
              id: 'c1',
              workspaceId: 'ws1',
              taskId: 't1',
              authorId: 'u1',
              authorName: 'Ava Patel',
              parentCommentId: null,
              body: 'Agreed to enforce sliding window.',
              createdAt: '2026-12-30T09:00:00Z',
            },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith('/ai/catch-up')) {
        return new Response(
          JSON.stringify({
            decisions: [
              {
                text: 'Enforce sliding window.',
                sourceCommentId: 'c1',
                authorName: 'Ava Patel',
                commentCreatedAt: '2026-12-30T09:00:00Z',
              },
            ],
            openQuestions: [],
            actionItems: [
              {
                text: 'Add retry-after test',
                suggestedTitle: 'Add Retry-After header test',
                suggestedPriority: 'HIGH',
                sourceCommentId: 'c1',
                authorName: 'Ava Patel',
                commentCreatedAt: '2026-12-30T09:00:00Z',
              },
            ],
            commentCount: 1,
            generatedAt: '2026-12-30T10:00:00Z',
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/ai/suggest-assignees')) {
        return new Response(
          JSON.stringify({
            suggestions: [
              {
                userId: 'u2',
                name: 'Elena Rostova',
                email: 'elena@flowbit.dev',
                openTaskCount: 1,
                openEstimatePoints: 2,
                similarTaskKeys: ['FLW-2'],
                why: 'Lightest workload and completed FLW-2.',
              },
            ],
            autoAssigned: false,
            generatedAt: '2026-12-30T10:00:00Z',
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/tasks') && init?.method === 'POST') {
        createdTaskCalls += 1;
        return new Response(
          JSON.stringify({
            id: 't99',
            workspaceId: 'ws1',
            projectId: 'p1',
            statusId: 's1',
            assigneeId: null,
            number: 99,
            key: 'FLW-99',
            title: 'Add Retry-After header test',
            description: null,
            priority: 'HIGH',
            estimate: null,
            position: 'a99',
            version: 1,
            dueAt: null,
            createdAt: '2026-12-30T10:00:00Z',
          }),
          { status: 201 },
        );
      }
      if (url.endsWith('/tasks/t1') && init?.method === 'PATCH') {
        assignCalls += 1;
        return new Response(
          JSON.stringify({
            id: 't1',
            workspaceId: 'ws1',
            projectId: 'p1',
            statusId: 's1',
            assigneeId: 'u2',
            number: 1,
            key: 'FLW-1',
            title: 'Implement rate limit',
            description: null,
            priority: 'URGENT',
            estimate: 3,
            position: 'a1',
            version: 2,
            dueAt: null,
            createdAt: '2026-12-30T08:00:00Z',
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    });

    withProviders(
      <TaskDetailDrawer
        open={true}
        onOpenChange={() => {}}
        workspaceId="ws1"
        projectId="p1"
        workspaceRole="OWNER"
        task={{
          id: 't1',
          workspaceId: 'ws1',
          projectId: 'p1',
          statusId: 's1',
          assigneeId: null,
          number: 1,
          key: 'FLW-1',
          title: 'Implement rate limit',
          description: null,
          priority: 'URGENT',
          estimate: 3,
          position: 'a1',
          version: 1,
          dueAt: null,
          createdAt: '2026-12-30T08:00:00Z',
        }}
      />,
    );

    // Suggest assignees does NOT assign automatically
    await user.click(screen.getByRole('button', { name: /suggest assignees/i }));
    expect(await screen.findByText('Elena Rostova')).toBeInTheDocument();
    expect(assignCalls).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Assign' }));
    expect(assignCalls).toBe(1);

    // Catch me up requires confirmation dialog before creating task
    await user.click(screen.getByRole('button', { name: /catch me up/i }));
    expect(await screen.findByText('Enforce sliding window.')).toBeInTheDocument();
    expect(createdTaskCalls).toBe(0);

    await user.click(screen.getByRole('button', { name: /turn into task/i }));
    const dialog = await screen.findByRole('dialog', { name: /confirm new task/i });
    expect(createdTaskCalls).toBe(0);

    await user.click(
      within(dialog).getByRole('button', { name: /confirm & create task/i }),
    );
    expect(createdTaskCalls).toBe(1);
  });

  it('renders risk scan badges and 1-line explanations', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          tasks: [
            {
              taskId: 't1',
              key: 'FLW-1',
              title: 'Unblock deploy',
              priority: 'URGENT',
              dueAt: '2026-12-31T00:00:00Z',
              riskReasons: ['NEAR_DUE_DATE', 'BLOCKED'],
              oneLineReason: 'Due tomorrow and blocked by FLW-0.',
            },
          ],
          scannedCount: 4,
          generatedAt: '2026-12-30T10:00:00Z',
        }),
        { status: 200 },
      ),
    );

    const onSelectTask = vi.fn();
    withProviders(
      <AiRiskPanel workspaceId="ws1" projectId="p1" onSelectTask={onSelectTask} />,
    );

    await user.click(screen.getByRole('button', { name: /scan tasks at risk/i }));
    expect(await screen.findByText('Due tomorrow and blocked by FLW-0.')).toBeInTheDocument();
    expect(screen.getByText('Near Due Date')).toBeInTheDocument();
    expect(screen.getByText('Blocked')).toBeInTheDocument();
  });
});
