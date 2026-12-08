import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

const id = z.uuid().toLowerCase();
const version = z.number().int().min(1).max(2147483647);
const day = z.iso.date().refine((value) => value >= '0001-01-01');
const money = z.number().int().min(1).max(1_000_000_000_000);
const text = (max: number) => z.string().trim().min(1).max(max);
const staffId = text(200);

const terms = {
  propertyId: id,
  agentId: staffId,
  purpose: z.enum(['sale', 'rent']),
  dealValueFils: money,
  closedOn: day,
  commissionFils: money,
  agentShareBps: z.number().int().min(1).max(10_000),
};
const versioned = { submissionId: id, expectedVersion: version };

export const createSchema = z.strictObject({
  submissionId: id,
  leadId: id,
  expectedLeadVersion: version,
  ...terms,
});
export const updateSchema = z.strictObject({ ...versioned, ...terms });
export const replacementSchema = z.strictObject({
  ...versioned,
  expectedLeadVersion: version,
  reason: text(500),
  ...terms,
});
export const entrySchema = z.strictObject({
  ...versioned,
  amountFils: money,
  occurredOn: day,
  reference: text(120).optional(),
  note: text(500).optional(),
});
export const voidSchema = z.strictObject({ ...versioned, reason: text(500) });

const queryInteger = (max: number) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(max));
const listSchema = z
  .strictObject({
    page: queryInteger(2147483647).default(1),
    pageSize: queryInteger(50).default(20),
    status: z.enum(['active', 'void']).default('active'),
    collectionStatus: z
      .enum(['not_received', 'partially_received', 'fully_received'])
      .optional(),
    paymentStatus: z
      .enum([
        'awaiting_collection',
        'ready_to_pay',
        'partially_paid',
        'fully_paid',
      ])
      .optional(),
    closedFrom: day.optional(),
    closedTo: day.optional(),
    agentId: staffId.optional(),
  })
  .refine(
    ({ closedFrom, closedTo }) =>
      !closedFrom || !closedTo || closedFrom <= closedTo,
  );

export function invalidInput(message = 'Invalid deal commission input') {
  return new AppError(400, 'VALIDATION_ERROR', message);
}

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw invalidInput();
  return result.data;
}

export const parseId = (value: unknown) => parse(id, value);

export function parseQuery(url: string) {
  const values = Object.create(null) as Record<string, string>;
  for (const [key, value] of new URL(url, 'http://local').searchParams) {
    if (Object.hasOwn(values, key))
      throw invalidInput('Duplicate query parameter');
    values[key] = value;
  }
  return parse(listSchema, values);
}

export type CreateInput = z.infer<typeof createSchema>;
export type UpdateInput = z.infer<typeof updateSchema>;
export type ReplacementInput = z.infer<typeof replacementSchema>;
export type EntryInput = z.infer<typeof entrySchema>;
export type VoidInput = z.infer<typeof voidSchema>;
export type ListQuery = z.infer<typeof listSchema>;
