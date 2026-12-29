import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ProjectOverviewPage } from '@/pages/ProjectOverviewPage';
import { useAuthStore } from '@/stores/auth-store';

function renderWorkspaceRoute(initialPath: string) {
  useAuthStore.setState({
    user: {
      id: 'u1',
      email: 'owner@flowbit.dev',
      name: 'Ava Patel',
      avatarUrl: null,
      emailVerifiedAt: '2026-12-30T00:00:00Z',
    },
    accessToken: 'test-token',
    initialized: true,
  });

  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[initialPath]}>
              <Routes>
                <Route path="/w/:slug/projects" element={<ProjectsPage />} />
                <Route
                  path="/w/:slug/projects/:projectId"
                  element={<ProjectOverviewPage />}
                />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MotionConfig>,
  );
}

describe('ProjectsPage & ProjectOverviewPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty state when workspace has zero projects and hides create for Viewer', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/workspaces')) {
        return new Response(
          JSON.stringify([
            {
              id: 'ws-1',
              name: 'Demo WS',
              slug: 'demo-ws',
              ownerId: 'u1',
              role: 'VIEWER',
              memberCount: 1,
              createdAt: '2026-12-30T00:00:00Z',
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/projects')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    renderWorkspaceRoute('/w/demo-ws/projects');

    expect(await screen.findByText(/no projects in this workspace/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new project/i })).not.toBeInTheDocument();
  });

  it('renders project overview progress, upcoming deadlines, and recent activity', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/workspaces')) {
        return new Response(
          JSON.stringify([
            {
              id: 'ws-1',
              name: 'Demo WS',
              slug: 'demo-ws',
              ownerId: 'u1',
              role: 'OWNER',
              memberCount: 2,
              createdAt: '2026-12-30T00:00:00Z',
            },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith('/overview')) {
        return new Response(
          JSON.stringify({
            project: {
              id: 'proj-1',
              workspaceId: 'ws-1',
              key: 'FLW',
              name: 'Flowbit Core',
              description: 'Core platform delivery',
              color: '#8B5CF6',
              icon: 'rocket',
              dueDate: '2027-01-15T00:00:00Z',
              archivedAt: null,
              memberCount: 2,
              taskCount: 4,
              completedTaskCount: 3,
              createdAt: '2026-12-30T00:00:00Z',
              updatedAt: '2026-12-30T00:00:00Z',
            },
            totalTasks: 4,
            completedTasks: 3,
            inProgressTasks: 1,
            todoTasks: 0,
            completionPercent: 75,
            statusBreakdown: [],
            upcomingDeadlines: [
              {
                id: 't-4',
                key: 'FLW-4',
                title: 'Ship RBAC integration tests',
                priority: 'URGENT',
                dueAt: '2027-01-05T17:00:00Z',
                statusName: 'In Progress',
                assigneeName: 'Ava Patel',
              },
            ],
            recentActivity: [
              {
                id: 'act-1',
                action: 'project.created',
                entityType: 'project',
                entityId: 'proj-1',
                actorName: 'Ava Patel',
                metadata: {},
                createdAt: '2026-12-30T00:00:00Z',
              },
            ],
            members: [
              {
                id: 'pm-1',
                userId: 'u1',
                name: 'Ava Patel',
                email: 'owner@flowbit.dev',
                avatarUrl: null,
                role: 'LEAD',
                joinedAt: '2026-12-30T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/members') || url.endsWith('/tasks')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    renderWorkspaceRoute('/w/demo-ws/projects/proj-1');

    expect(await screen.findByText('Flowbit Core')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
    expect(screen.getByText('Ship RBAC integration tests')).toBeInTheDocument();
    expect(screen.getByText('project.created')).toBeInTheDocument();
  });
});
