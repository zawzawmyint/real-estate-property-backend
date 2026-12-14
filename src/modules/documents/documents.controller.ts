import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
import type { createDocuments } from './documents.service.js';
import { parse, schemas, type Action } from './documents.schema.js';
import type { Identity } from './documents.repository.js';
import type { createDocumentStorage } from './storage.js';
import { DOCUMENT_BATCH_LIMIT } from './storage.multipart.js';
const page = z.strictObject({
  page: z.coerce.number().int().positive().max(1000000).default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20),
});
const empty = z.strictObject({});
const mode = z.strictObject({ mode: z.enum(['preview', 'download']) });
const uuid = z.uuid();
type Storage = ReturnType<typeof createDocumentStorage>;
function actor(res: Response): Identity {
  return res.locals.documentActor;
}
export function documentController(
  service: ReturnType<typeof createDocuments>,
  storage: Storage,
) {
  let reading = 0;
  const quotas = new Map<
    string,
    { until: number; count: number; bytes: number }
  >();
  const identify =
    (staff: boolean): RequestHandler =>
    (req, res, next) => {
      const identity: Identity = staff
        ? {
            realm: 'staff',
            staff: res.locals.staff,
            leadId: parse(uuid, req.params.leadId),
          }
        : {
            realm: 'client',
            id: res.locals.client.id,
            sessionId: res.locals.client.sessionId,
          };
      res.locals.documentActor = identity;
      res.set('Cache-Control', 'private, no-store');
      const key =
        identity.realm +
        ':' +
        (identity.realm === 'staff' ? identity.staff.id : identity.id);
      const now = Date.now();
      if (quotas.size > 5000)
        for (const [k, v] of quotas) if (v.until <= now) quotas.delete(k);
      const prior = quotas.get(key);
      const quota =
        prior && prior.until > now
          ? prior
          : { until: now + 60000, count: 0, bytes: 0 };
      res.locals.reserveDocumentBytes = (bytes: number) => {
        if (quota.bytes + bytes > 8 * DOCUMENT_BATCH_LIMIT) {
          res.set(
            'Retry-After',
            String(Math.max(1, Math.ceil((quota.until - Date.now()) / 1000))),
          );
          throw new AppError(429, 'RATE_LIMITED', 'Transfer limit reached');
        }
        quota.bytes += bytes;
      };
      if (++quota.count > 240 || (!prior && quotas.size >= 10000)) {
        res.set('Retry-After', String(Math.ceil((quota.until - now) / 1000)));
        throw new AppError(429, 'RATE_LIMITED', 'Try again later');
      }
      quotas.set(key, quota);
      next();
    };
  const list =
    (kind: string): RequestHandler =>
    async (req, res) => {
      const { page: p, pageSize } = parse(page, req.query);
      res.json(await service.list(actor(res), kind, p, pageSize));
    };
  const file =
    (kind: string): RequestHandler =>
    async (req, res) => {
      const preview = parse(mode, req.query).mode === 'preview';
      const args = [
        actor(res),
        kind,
        parse(uuid, req.params.id),
        parse(uuid, req.params.fileId),
        preview,
      ] as const;
      const f = await service.file(...args, false);
      if (reading >= 8)
        throw new AppError(503, 'DOCUMENT_BUSY', 'Try again later');
      res.locals.reserveDocumentBytes(f.bytes);
      reading++;
      let content;
      try {
        content = await storage.read(f.key, f.mediaType, preview);
        await service.file(...args, true);
      } finally {
        reading--;
      }
      const extension =
        content.mediaType === 'image/png'
          ? 'png'
          : content.mediaType === 'image/jpeg'
            ? 'jpg'
            : 'pdf';
      res
        .set({
          'Content-Type': content.mediaType,
          'Content-Disposition':
            (preview ? 'inline' : 'attachment') +
            '; filename="document.' +
            extension +
            '"',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
        })
        .end(content.data);
    };
  const write =
    (action: Action): RequestHandler =>
    async (req, res) => {
      parse(empty, req.query);
      const identity = actor(res);
      const id = req.params.id === undefined ? '' : parse(uuid, req.params.id);
      const key = parse(uuid, req.get('Idempotency-Key'));
      let uploaded: Awaited<ReturnType<Storage['parse']>> | undefined;
      let keep = false;
      try {
        let body: unknown = req.body;
        if (
          ['library', 'records', 'replace', 'submit', 'submission'].includes(
            action,
          )
        ) {
          await service.preflight(identity, action, id, key);
          if (!req.is('multipart/form-data'))
            throw new AppError(
              415,
              'INVALID_TYPE',
              'Multipart upload required',
            );
          res.locals.reserveDocumentBytes(DOCUMENT_BATCH_LIMIT);
          uploaded = await storage.parse(req);
          // Release the unused reservation only after the complete batch has been validated.
          res.locals.reserveDocumentBytes(
            uploaded.files.reduce((sum, file) => sum + file.bytes, 0) -
              DOCUMENT_BATCH_LIMIT,
          );
          body = uploaded.metadata;
        } else if (req.method === 'DELETE') {
          if (
            req.headers['transfer-encoding'] ||
            Number(req.headers['content-length'] ?? 0) !== 0
          )
            throw new AppError(422, 'INVALID_INPUT', 'Unexpected body');
          body = {
            expectedRevision: Number(
              req.get('If-Match')?.replace(/^"(\d+)"$/, '$1'),
            ),
          };
        }
        const { replay, result } = await service.write(identity, {
          action,
          id,
          key,
          body: parse(schemas[action] as z.ZodType, body),
          files: uploaded?.files ?? [],
        });
        keep = !replay;
        if (result === null) res.status(204).end();
        else
          res
            .status(
              ['library', 'records', 'request', 'replace', 'share'].includes(
                action,
              )
                ? 201
                : 200,
            )
            .json(result);
      } catch (error) {
        if (error instanceof AppError && error.code === 'REMINDER_LIMIT')
          res.set('Retry-After', '86400');
        throw error;
      } finally {
        if (uploaded && !keep)
          await storage.remove(
            await service.unreferenced(uploaded.files.map((f) => f.key)),
          );
      }
    };
  return { identify, list, file, write };
}
