import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
export const personal = [
  'emirates_id',
  'passport',
  'residence_visa',
  'salary_certificate',
  'bank_statement',
] as const;
const transaction = ['contract', 'receipt', 'other'] as const;
const label = z.string().trim().min(1).max(80).optional();
const named = (item: { type: string; label?: string | undefined }) =>
  (item.type === 'other') === !!item.label;
const note = z.string().trim().min(1).max(500);
const expectedRevision = z.int().positive();
const linkRevision = z.string().min(1).max(200);
const versionId = z.uuid();
const revision = z.strictObject({ expectedRevision });
const linked = revision.extend({ linkRevision });
export const schemas = {
  request: z.strictObject({
    linkRevision,
    items: z
      .array(
        z
          .strictObject({ type: z.enum([...personal, ...transaction]), label })
          .refine(named),
      )
      .min(1)
      .max(10),
    message: note.optional(),
    dueDate: z.iso.date().optional(),
  }),
  review: revision
    .extend({ decision: z.enum(['verify', 'reject']), reason: note.optional() })
    .refine((v) => (v.decision === 'reject') === !!v.reason),
  cancel: linked,
  remind: linked,
  submission: linked,
  submit: revision,
  reuse: revision.extend({ versionId }),
  library: z.strictObject({ type: z.enum(personal) }),
  records: z
    .strictObject({
      type: z.enum(transaction),
      label,
      dealId: z.uuid().optional(),
    })
    .refine(named),
  replace: revision,
  share: linked.extend({ versionId }),
  withdraw: revision,
  revoke: revision,
};
export type Action = keyof typeof schemas;
export function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new AppError(422, 'VALIDATION_ERROR', 'Invalid document input');
  return result.data;
}
