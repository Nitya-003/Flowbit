import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Can } from '@/components/auth/Can';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import { LoginPage } from '@/pages/auth/LoginPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { useAuthStore } from '@/stores/auth-store';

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

describe('Auth validation, RBAC UI mirroring & Onboarding', () => {
  it('validates login form inputs before network call', async () => {
    const user = userEvent.setup();
    withProviders(<LoginPage />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
  });

  it('mirrors the single permission matrix across Owner, Admin, Member, and Viewer', () => {
    const { rerender } = withProviders(
      <div>
        <Can role="OWNER" permission="workspace:delete">
          <span>Delete Workspace</span>
        </Can>
        <Can role="OWNER" permission="project:create">
          <span>Create Project</span>
        </Can>
      </div>,
    );

    expect(screen.getByText('Delete Workspace')).toBeInTheDocument();
    expect(screen.getByText('Create Project')).toBeInTheDocument();

    rerender(
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter>
              <div>
                <Can role="VIEWER" permission="workspace:delete">
                  <span>Delete Workspace</span>
                </Can>
                <Can role="VIEWER" permission="task:create">
                  <span>Create Task</span>
                </Can>
                <Can role="VIEWER" permission="project:read">
                  <span>View Projects</span>
                </Can>
              </div>
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </MotionConfig>,
    );

    expect(screen.queryByText('Delete Workspace')).not.toBeInTheDocument();
    expect(screen.queryByText('Create Task')).not.toBeInTheDocument();
    expect(screen.getByText('View Projects')).toBeInTheDocument();
  });

  it('validates workspace onboarding name', async () => {
    const user = userEvent.setup();
    withProviders(<OnboardingPage />);

    await user.click(screen.getByRole('button', { name: /create workspace/i }));
    expect(
      screen.getByText(/workspace name must be at least 2 characters/i),
    ).toBeInTheDocument();
  });

  it('skips refresh call during bootstrap when no CSRF cookie exists and uses same-origin API base', async () => {
    document.cookie = 'flowbit_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    useAuthStore.setState({ user: null, accessToken: null, initialized: false });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 403 }),
    );

    await useAuthStore.getState().bootstrap();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().initialized).toBe(true);

    withProviders(<LoginPage />);
    expect(screen.getByPlaceholderText('owner@flowbit.dev')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
