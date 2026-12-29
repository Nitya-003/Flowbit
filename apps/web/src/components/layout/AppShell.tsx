import * as React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui-store';
import {
  CommandPalette,
  type CommandItem,
  Drawer,
  DrawerContent,
  FlowbitLogo,
  Tooltip,
} from '@/components/ui';

export interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface AppShellProps {
  navItems: readonly NavItem[];
  breadcrumbs: readonly BreadcrumbItem[];
  commandItems?: readonly CommandItem[];
  sidebarHeader?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  topBarActions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  navItems,
  breadcrumbs,
  commandItems = [],
  sidebarHeader,
  sidebarFooter,
  topBarActions,
  children,
}: AppShellProps) {
  const location = useLocation();
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
  } = useUiStore();

  const renderNavLinks = (collapsed: boolean, onNavigate?: () => void) => (
    <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-2 py-3">
      {navItems.map((item) => {
        const active =
          location.pathname === item.to ||
          (item.to !== '/' && location.pathname.startsWith(`${item.to}/`));
        const link = (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-focus',
              active
                ? 'border border-border bg-elevated text-foreground'
                : 'border border-transparent text-muted-foreground hover:bg-elevated/60 hover:text-foreground',
              collapsed && 'justify-center px-2',
            )}
          >
            <span className="shrink-0" aria-hidden="true">
              {item.icon}
            </span>
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );

        return collapsed ? (
          <Tooltip key={item.to} content={item.label} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-[10px] focus:bg-primary-fill focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          'hidden md:flex flex-col border-r border-border bg-surface transition-[width] duration-200 shrink-0',
          sidebarCollapsed ? 'w-16' : 'w-60',
        )}
      >
        <div
          className={cn(
            'flex h-14 items-center border-b border-border px-3',
            sidebarCollapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Link
            to="/design"
            aria-label="Flowbit home"
            className="rounded-[8px] focus-visible:outline-none focus-visible:shadow-focus"
          >
            <FlowbitLogo showWordmark={!sidebarCollapsed} size="sm" />
          </Link>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {sidebarHeader && !sidebarCollapsed && (
          <div className="border-b border-border p-3">{sidebarHeader}</div>
        )}

        {renderNavLinks(sidebarCollapsed)}

        {sidebarCollapsed && (
          <div className="flex justify-center border-t border-border p-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-muted-foreground transition-colors duration-150 hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {sidebarFooter && !sidebarCollapsed && (
          <div className="border-t border-border p-3">{sidebarFooter}</div>
        )}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <Drawer open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
        <DrawerContent
          side="left"
          title="Navigation"
          description="Workspace navigation"
          className="max-w-[280px]"
        >
          <div className="flex h-full flex-col -m-6">
            {sidebarHeader && (
              <div className="border-b border-border p-4">{sidebarHeader}</div>
            )}
            {renderNavLinks(false, () => setMobileSidebarOpen(false))}
            {sidebarFooter && (
              <div className="border-t border-border p-4">{sidebarFooter}</div>
            )}
          </div>
        </DrawerContent>
      </Drawer>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/90 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-surface text-foreground transition-colors hover:bg-elevated md:hidden focus-visible:outline-none focus-visible:shadow-focus"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && (
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    {crumb.to && !isLast ? (
                      <Link
                        to={crumb.to}
                        className="truncate text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus rounded px-1"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        className={cn(
                          'truncate px-1',
                          isLast ? 'font-medium text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open command palette"
              className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-border bg-surface px-2.5 sm:px-3 text-xs text-muted-foreground transition-colors duration-150 hover:border-[#353541] hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-border bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                Ctrl+K
              </kbd>
            </button>
            {topBarActions}
          </div>
        </header>

        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        items={commandItems}
      />
    </div>
  );
}
