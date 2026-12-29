import { z } from 'zod';

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.unknown()).optional(),
    requestId: z.string(),
    timestamp: z.string(),
    path: z.string(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const pageInfoSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  limit: z.number().int().positive(),
});

export type PageInfo = z.infer<typeof pageInfoSchema>;
