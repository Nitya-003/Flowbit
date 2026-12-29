import { describe, expect, it } from 'vitest';
import {
  WORKSPACE_ROLES,
  hasAllPermissions,
  hasPermission,
  signUpSchema,
  createProjectSchema,
} from './index';

describe('shared permission matrix & schemas', () => {
  it('enforces Owner > Admin > Member > Viewer hierarchy', () => {
    expect(WORKSPACE_ROLES).toEqual(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']);
    expect(hasPermission('OWNER', 'workspace:delete')).toBe(true);
    expect(hasPermission('ADMIN', 'workspace:delete')).toBe(false);
    expect(hasPermission('ADMIN', 'member:invite')).toBe(true);
    expect(hasPermission('MEMBER', 'member:invite')).toBe(false);
    expect(hasPermission('MEMBER', 'task:create')).toBe(true);
    expect(hasPermission('VIEWER', 'task:create')).toBe(false);
    expect(hasAllPermissions('VIEWER', ['workspace:read', 'task:read'])).toBe(true);
    expect(hasPermission(null, 'workspace:read')).toBe(false);
  });

  it('validates signup and project schemas', () => {
    expect(
      signUpSchema.parse({
        name: 'Ava Patel',
        email: 'AVA@EXAMPLE.COM',
        password: 'supersecretpassword',
      }).email,
    ).toBe('ava@example.com');

    expect(
      createProjectSchema.parse({
        name: 'Flowbit Core',
        key: 'flw',
      }).key,
    ).toBe('FLW');
  });
});
