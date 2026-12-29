import * as React from 'react';
import {
  hasPermission,
  type Permission,
  type WorkspaceRole,
} from '@flowbit/shared';

interface CanProps {
  role: WorkspaceRole | null | undefined;
  permission: Permission;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Mirrors the single canonical permission matrix from @flowbit/shared in the UI.
 */
export function Can({ role, permission, fallback = null, children }: CanProps) {
  if (!hasPermission(role, permission)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

export function usePermission(
  role: WorkspaceRole | null | undefined,
  permission: Permission,
): boolean {
  return hasPermission(role, permission);
}
