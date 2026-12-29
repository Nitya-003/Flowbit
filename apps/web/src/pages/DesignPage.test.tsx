import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import { DesignPage } from '@/pages/DesignPage';
import { useUiStore } from '@/stores/ui-store';

function renderDesignPage() {
  useUiStore.setState({
    sidebarCollapsed: false,
    mobileSidebarOpen: false,
    commandPaletteOpen: false,
  });

  return render(
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/design']}>
            <DesignPage />
          </MemoryRouter>
        </ToastProvider>
      </TooltipProvider>
    </MotionConfig>,
  );
}

describe('DesignPage & Design System', () => {
  it('renders tokens, typography, badges with labels, and app shell', () => {
    renderDesignPage();

    expect(
      screen.getByRole('heading', { name: /calm, dense developer primitives/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('#050505 · --bg')).toBeInTheDocument();
    expect(screen.getByText('#7C3AED · --primary-fill')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /milestone progress/i })).toHaveAttribute(
      'aria-valuenow',
      '68',
    );
    expect(screen.getAllByText('FLW-101').length).toBeGreaterThan(0);
  });

  it('toggles data table between loading, empty, error, and ready states', async () => {
    const user = userEvent.setup();
    renderDesignPage();

    const group = screen.getByRole('group', { name: /table state selector/i });

    await user.click(within(group).getByRole('button', { name: 'Loading' }));
    expect(screen.getByRole('status', { name: /loading content/i })).toBeInTheDocument();

    await user.click(within(group).getByRole('button', { name: 'Empty' }));
    expect(screen.getByText(/no tasks match this filter/i)).toBeInTheDocument();

    await user.click(within(group).getByRole('button', { name: 'Error' }));
    expect(screen.getByText(/unable to load workspace tasks/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(screen.getByText('Implement rotating refresh token reuse detection')).toBeInTheDocument();
  });

  it('opens and navigates the command palette via Ctrl+K', async () => {
    const user = userEvent.setup();
    renderDesignPage();

    await user.keyboard('{Control>}k{/Control}');
    const searchBox = await screen.findByRole('combobox', { name: /search commands/i });
    expect(searchBox).toBeInTheDocument();

    await user.type(searchBox, 'success toast');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Task updated')).toBeInTheDocument();
  });

  it('opens dialog and drawer and collapses sidebar', async () => {
    const user = userEvent.setup();
    renderDesignPage();

    await user.click(screen.getByRole('button', { name: 'Open Dialog' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Create new project');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Open Drawer' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('FLW-101 Details');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(useUiStore.getState().sidebarCollapsed).toBe(true);
  });
});
