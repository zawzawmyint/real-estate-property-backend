import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

const positive = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().positive());
export const pageSchema = z.strictObject({
  page: positive.default(1),
  pageSize: positive.pipe(z.number().max(50)).default(20),
});
export const viewingSchema = pageSchema.extend({
  scope: z.enum(['upcoming', 'history']).default('upcoming'),
});
export const issueSchema = z.strictObject({
  expectedVersion: z.number().int().positive(),
});
export const acceptSchema = z.strictObject({
  token: z
    .string()
    .max(512)
    .regex(/^[A-Za-z0-9_-]{43}$/),
});
export const idSchema = z.uuid();
export type Page = z.infer<typeof pageSchema>;
export type ViewingQuery = z.infer<typeof viewingSchema>;

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new AppError(422, 'VALIDATION_ERROR', 'Invalid client portal input');
  return result.data;
}
