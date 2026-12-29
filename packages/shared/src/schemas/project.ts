import { z } from 'zod';

export const PROJECT_COLORS = [
  '#8B5CF6',
  '#22D3EE',
  '#34D399',
  '#FBBF24',
  '#FB7185',
  '#9A9AA8',
] as const;

export const PROJECT_ICONS = [
  'layers',
  'rocket',
  'code',
  'shield',
  'sparkles',
  'folder',
  'target',
  'cpu',
] as const;

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(80),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2–10 uppercase alphanumeric characters starting with a letter'),
  description: z.string().trim().max(1000).optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex code').default('#8B5CF6'),
  icon: z.string().trim().min(1).max(32).default('layers'),
  dueDate: z.string().datetime().optional().nullable(),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  archived: z.boolean().optional(),
});

export const addProjectMemberSchema = z.object({
  userId: z.string().uuid('Valid userId is required'),
  role: z.enum(['LEAD', 'CONTRIBUTOR', 'VIEWER']).default('CONTRIBUTOR'),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
