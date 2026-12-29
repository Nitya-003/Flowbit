import permissionMatrix from './permission-matrix.json';

export const WORKSPACE_ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const PERMISSIONS = [
  'workspace:read',
  'workspace:update',
  'workspace:delete',
  'member:read',
  'member:invite',
  'member:update_role',
  'member:remove',
  'project:read',
  'project:create',
  'project:update',
  'project:archive',
  'project:manage_members',
  'workflow:read',
  'workflow:manage',
  'task:read',
  'task:create',
  'task:update',
  'task:move',
  'task:delete',
  'comment:read',
  'comment:create',
  'file:read',
  'file:upload',
  'analytics:read',
  'audit:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<WorkspaceRole, readonly Permission[]> =
  permissionMatrix.matrix as Record<WorkspaceRole, readonly Permission[]>;

export function hasPermission(
  role: WorkspaceRole | null | undefined,
  permission: Permission,
): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hasAllPermissions(
  role: WorkspaceRole | null | undefined,
  required: readonly Permission[],
): boolean {
  return required.every((perm) => hasPermission(role, perm));
}
