import { z } from 'zod';

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const aiBreakdownRequestSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(5, 'Describe your project goal in at least 5 characters')
    .max(1000, 'Goal must be at most 1000 characters'),
});

export const aiBreakdownDraftTaskSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(240),
  description: z.string().trim().max(4000).default(''),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  estimate: z.number().int().min(1).max(40).nullable().default(null),
});

export const bulkCreateTasksSchema = z.object({
  tasks: z
    .array(aiBreakdownDraftTaskSchema)
    .min(1, 'Approve at least one task to save')
    .max(20),
});

export const aiSummarizeProjectRequestSchema = z
  .object({
    fromDate: z.string().min(10, 'Start date is required'),
    toDate: z.string().min(10, 'End date is required'),
  })
  .refine((v) => new Date(v.fromDate) <= new Date(v.toDate), {
    message: 'Start date must be on or before end date',
    path: ['toDate'],
  });

export type AiBreakdownRequest = z.infer<typeof aiBreakdownRequestSchema>;
export type AiBreakdownDraftTask = z.infer<typeof aiBreakdownDraftTaskSchema>;
export type BulkCreateTasksInput = z.infer<typeof bulkCreateTasksSchema>;
export type AiSummarizeProjectRequest = z.infer<typeof aiSummarizeProjectRequestSchema>;
