import type {
  Transaction,
  Database,
} from '../../infrastructure/database/transaction.js';
import { serializedTransaction } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { ProducerConfig } from '../email/email.config.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import { documentEvent } from './events.js';
import {
  access,
  active,
  conflict,
  missing,
  findRequest,
  findDocument,
  findShare,
  requestDto,
  docDto,
  shareDto,
  scope,
  ownership,
  hash,
  dubaiToday,
  list,
  allowedSubmission,
  handle,
  type Access,
  type Identity,
} from './documents.repository.js';
import { schemas, parse, personal, type Action } from './documents.schema.js';
type FileInput = {
  key: string;
  mediaType: string;
  bytes: number;
  digest: string;
};
type Command = {
  action: Action;
  id: string;
  key: string;
  body: unknown;
  files: FileInput[];
};
type Event = Parameters<typeof documentEvent>[1];
type Emit = (
  action: Event['action'],
  targetId: string,
  leadId?: string,
  linkRevision?: string,
  requestIds?: string[],
) => Promise<void>;
const pending = ['awaiting_upload', 'rejected'];
function revision(actual: number, expected: number) {
  if (actual !== expected) throw conflict();
}
function writable(a: Access) {
  if (a.realm === 'staff' && !active(a.lead)) throw conflict();
}
function staffLink(a: Access, linkRevision: string) {
  if (
    a.realm !== 'staff' ||
    a.lead.clientLink?.acceptedInvitationId !== linkRevision
  )
    throw conflict();
  return a.lead.id;
}
const fileData = (files: FileInput[]) => ({
  create: files.map(({ key, mediaType, bytes }, ordinal) => ({
    key,
    mediaType,
    bytes,
    ordinal,
  })),
});
async function createVersion(
  tx: Transaction,
  a: Access,
  files: FileInput[],
  type: string,
  label: string | null,
  leadId: string | null,
  dealId: string | null = null,
) {
  return tx.documentVersion.create({
    data: {
      revision: 1,
      uploaderRole: a.role,
      uploaderId: a.id,
      files: fileData(files),
      document: {
        create: { type, label, leadId, clientId: leadId ? null : a.id, dealId },
      },
    },
  });
}
async function completed(tx: Transaction, linkRevision: string) {
  const required = await tx.documentRequest.count({
    where: { linkRevision, status: { not: 'cancelled' } },
  });
  return (
    required > 0 &&
    !(await tx.documentRequest.count({
      where: { linkRevision, status: { notIn: ['verified', 'cancelled'] } },
    }))
  );
}
async function assertReplaceable(tx: Transaction, documentId: string) {
  if (
    await tx.documentAccessGrant.findFirst({
      where: { version: { documentId }, requestId: null, revokedAt: null },
      select: { id: true },
    })
  )
    throw conflict();
}
async function withdrawSubmission(
  tx: Transaction,
  row: Awaited<ReturnType<typeof findRequest>>,
  emit: Emit,
) {
  const prior = row.submission?.document;
  if (!prior?.leadId) return;
  // A cancelled or superseded submission must not remain reachable as a staff record.
  await tx.document.update({
    where: { id: prior.id },
    data: { withdrawnAt: new Date(), revision: { increment: 1 } },
  });
  const revoked = await tx.documentAccessGrant.updateManyAndReturn({
    where: { version: { documentId: prior.id }, revokedAt: null },
    data: { revokedAt: new Date(), revision: { increment: 1 } },
    select: { id: true },
  });
  for (const grant of revoked)
    await emit('revoked', grant.id, prior.leadId, row.linkRevision);
}
async function change(
  tx: Transaction,
  a: Access,
  c: Command,
  emit: Emit,
): Promise<string[]> {
  const { action, id, body, files } = c;
  switch (action) {
    case 'library':
    case 'records': {
      const item =
        action === 'library'
          ? parse(schemas.library, body)
          : parse(schemas.records, body);
      const dealId = 'dealId' in item ? (item.dealId ?? null) : null;
      if (
        dealId &&
        (a.realm !== 'staff' ||
          !(await tx.deal.findFirst({
            where: {
              id: dealId,
              leadId: a.lead.id,
              voidedAt: null,
              ...(a.role === 'agent' ? { agentId: a.id } : {}),
            },
          })))
      )
        throw missing();
      const v = await createVersion(
        tx,
        a,
        files,
        item.type,
        'label' in item ? (item.label ?? null) : null,
        a.realm === 'staff' ? a.lead.id : null,
        dealId,
      );
      await emit('created', v.id, a.realm === 'staff' ? a.lead.id : undefined);
      return [v.documentId];
    }
    case 'replace':
    case 'share': {
      const d = await findDocument(tx, a, id);
      if (d.archivedAt || d.deal?.voidedAt) throw conflict();
      if (action === 'share') {
        const input = parse(schemas.share, body);
        const leadId = staffLink(a, input.linkRevision);
        revision(d.revision, input.expectedRevision);
        if (
          d.versions[0]?.id !== input.versionId ||
          (await tx.documentAccessGrant.count({
            where: {
              version: { documentId: id },
              requestId: null,
              revokedAt: null,
            },
          }))
        )
          throw conflict();
        const g = await tx.documentAccessGrant.create({
          data: {
            versionId: input.versionId,
            actorId: a.id,
            linkRevision: input.linkRevision,
            leadId,
          },
        });
        await tx.document.update({
          where: { id },
          data: { revision: { increment: 1 } },
        });
        await emit('shared', g.id, leadId, g.linkRevision);
        return [g.id];
      }
      await assertReplaceable(tx, id);
      revision(d.revision, parse(schemas.replace, body).expectedRevision);
      await tx.document.update({
        where: { id },
        data: { revision: { increment: 1 } },
      });
      const v = await tx.documentVersion.create({
        data: {
          documentId: id,
          revision: d.revision + 1,
          uploaderRole: a.role,
          uploaderId: a.id,
          files: fileData(files),
        },
      });
      await emit('replaced', v.id, d.leadId ?? undefined);
      return [id];
    }
    case 'withdraw':
    case 'revoke': {
      const g =
        action === 'withdraw'
          ? await findShare(tx, a, id)
          : await tx.documentAccessGrant.findFirst({
              where: {
                id,
                ...scope(a),
                requestId: { not: null },
                revokedAt: null,
                actorId: a.id,
              },
            });
      if (!g) throw missing();
      revision(g.revision, parse(schemas[action], body).expectedRevision);
      await tx.documentAccessGrant.update({
        where: { id },
        data: { revokedAt: new Date(), revision: { increment: 1 } },
      });
      if (g.requestId)
        await tx.documentRequest.update({
          where: { id: g.requestId },
          data: {
            status: 'awaiting_upload',
            submissionId: null,
            revision: { increment: 1 },
            rejectionReason: null,
            reviewedAt: null,
          },
        });
      await emit('revoked', id, g.leadId, g.linkRevision);
      return [];
    }
    case 'request': {
      const input = parse(schemas.request, body);
      const leadId = staffLink(a, input.linkRevision);
      if (input.dueDate && input.dueDate < dubaiToday())
        throw new AppError(
          422,
          'INVALID_DATE',
          'Choose a current or future date',
        );
      const ids: string[] = [];
      for (const item of input.items) {
        const base = {
          leadId,
          linkRevision: input.linkRevision,
          type: item.type,
          label: item.label ?? null,
        };
        if (
          await tx.documentRequest.count({
            where: { ...base, status: { notIn: ['verified', 'cancelled'] } },
          })
        )
          throw conflict();
        const r = await tx.documentRequest.create({
          data: {
            ...base,
            message: input.message ?? null,
            dueDate: input.dueDate ?? null,
          },
        });
        ids.push(r.id);
      }
      await emit('requested', ids[0]!, leadId, input.linkRevision, ids);
      return ids;
    }
    default: {
      const row = await findRequest(tx, a, id);
      const input = parse(schemas[action], body);
      revision(row.revision, input.expectedRevision);
      if ('linkRevision' in input && typeof input.linkRevision === 'string')
        staffLink(a, input.linkRevision);
      const { leadId, linkRevision } = row;
      const increment = { increment: 1 };
      if (action === 'remind') {
        if (!pending.includes(row.status)) throw conflict();
        if (row.remindedAt && Date.now() - row.remindedAt.getTime() < 86400000)
          throw new AppError(429, 'REMINDER_LIMIT', 'Reminder already sent');
        await tx.documentRequest.update({
          where: { id },
          data: { remindedAt: new Date(), revision: increment },
        });
        await emit('reminded', id, leadId, linkRevision);
      } else if (action === 'review' || action === 'cancel') {
        if (![...pending, 'pending_review'].includes(row.status))
          throw conflict();
        if (action === 'review') {
          if (row.status !== 'pending_review' || !allowedSubmission(row, a))
            throw conflict();
          const review = parse(schemas.review, body);
          const status = review.decision === 'verify' ? 'verified' : 'rejected';
          await tx.documentDecision.create({
            data: {
              requestId: id,
              versionId: row.submissionId!,
              actorId: a.id,
              status,
              reason: review.reason ?? null,
            },
          });
          await tx.documentRequest.update({
            where: { id },
            data: {
              status,
              reviewedAt: new Date(),
              rejectionReason: review.reason ?? null,
              revision: increment,
            },
          });
          await emit(status, id, leadId, linkRevision);
        } else {
          await withdrawSubmission(tx, row, emit);
          await tx.documentAccessGrant.updateMany({
            where: { requestId: id, revokedAt: null },
            data: { revokedAt: new Date(), revision: increment },
          });
          await tx.documentRequest.update({
            where: { id },
            data: { status: 'cancelled', revision: increment },
          });
          await emit('cancelled', id, leadId, linkRevision);
        }
        if (await completed(tx, linkRevision))
          await emit('completed', leadId, leadId, linkRevision);
      } else {
        if (!pending.includes(row.status)) throw conflict();
        const privateFile =
          a.realm === 'client' && personal.some((t) => t === row.type);
        let versionId: string;
        if (action === 'reuse') {
          const reuse = parse(schemas.reuse, body);
          if (
            !privateFile ||
            !(await tx.documentVersion.findFirst({
              where: {
                id: reuse.versionId,
                document: { clientId: a.id, type: row.type },
              },
            }))
          )
            throw missing();
          versionId = reuse.versionId;
        } else {
          versionId = (
            await createVersion(
              tx,
              a,
              files,
              row.type,
              row.label,
              privateFile ? null : leadId,
            )
          ).id;
          if (privateFile) await emit('created', versionId);
        }
        if (versionId === row.submissionId) throw conflict();
        await withdrawSubmission(tx, row, emit);
        await tx.documentAccessGrant.updateMany({
          where: { requestId: id, revokedAt: null },
          data: { revokedAt: new Date(), revision: increment },
        });
        if (privateFile)
          await tx.documentAccessGrant.create({
            data: {
              requestId: id,
              versionId,
              actorId: a.id,
              leadId,
              linkRevision,
            },
          });
        await tx.documentRequest.update({
          where: { id },
          data: {
            submissionId: versionId,
            status: 'pending_review',
            reviewedAt: null,
            rejectionReason: null,
            revision: increment,
          },
        });
        await emit(
          row.status === 'rejected' ? 'resubmitted' : 'submitted',
          id,
          leadId,
          linkRevision,
        );
      }
      return [id];
    }
  }
}
async function present(
  tx: Transaction,
  a: Access,
  action: Action,
  ids: string[],
) {
  const id = ids[0]!;
  if (action === 'request')
    return {
      items: await Promise.all(
        ids.map(async (rid) => requestDto(await findRequest(tx, a, rid), a)),
      ),
    };
  if (['records', 'library', 'replace'].includes(action))
    return docDto(tx, a, await findDocument(tx, a, id));
  if (action === 'share') return shareDto(await findShare(tx, a, id));
  if (['withdraw', 'revoke', 'remind'].includes(action)) return null;
  return requestDto(await findRequest(tx, a, id), a);
}
export function createDocuments(
  database: Database,
  notifications: NotificationService,
  email: ProducerConfig | null,
) {
  return {
    async unreferenced(keys: string[]) {
      // A failure after commit must never remove an object referenced by a receipt.
      const referenced = await database.documentFile.findMany({
        where: { key: { in: keys } },
        select: { key: true },
      });
      const retained = new Set(referenced.map((row) => row.key));
      return keys.filter((key) => !retained.has(key));
    },
    list: (identity: Identity, kind: string, page: number, pageSize: number) =>
      serializedTransaction(database, async (tx) =>
        list(tx, await access(tx, identity), kind, page, pageSize),
      ),
    preflight: (identity: Identity, action: Action, id: string, key: string) =>
      serializedTransaction(database, async (tx) => {
        const a = await access(tx, identity);
        writable(a);
        if (action === 'replace') {
          const d = await findDocument(tx, a, id);
          if (d.archivedAt || d.deal?.voidedAt) throw conflict();
          await assertReplaceable(tx, id);
        }
        if (action === 'submit' || action === 'submission') {
          const row = await findRequest(tx, a, id);
          if (
            !pending.includes(row.status) &&
            !(await tx.documentReceipt.findUnique({
              where: { id: receiptId(a, action, id, key) },
            }))
          )
            throw conflict();
        }
      }),
    write: (identity: Identity, c: Command) =>
      notifications.transactionWithChanges(async (tx, recipients) => {
        await tx.$executeRaw`UPDATE "DocumentReceipt" SET "id"="id" WHERE 0`;
        const a = await access(tx, identity);
        writable(a);
        const id = receiptId(a, c.action, c.id, c.key);
        const digest = hash([c.body, c.files.map((f) => f.digest)]);
        const previous = await tx.documentReceipt.findUnique({ where: { id } });
        if (previous && previous.digest !== digest) throw conflict();
        const emit: Emit = async (
          action,
          targetId,
          leadId,
          linkRevision,
          requestIds,
        ) => {
          await documentEvent(
            tx,
            {
              action,
              targetId,
              actorId: a.id,
              actorRealm: a.realm,
              ...(leadId ? { leadId } : {}),
              ...(linkRevision ? { linkRevision } : {}),
              ...(requestIds ? { requestIds } : {}),
            },
            recipients,
            email,
          );
        };
        const receipt: { ids: string[]; outcome: string } | null = previous
          ? JSON.parse(previous.resultIds)
          : null;
        const ids = receipt?.ids ?? (await change(tx, a, c, emit));
        if (receipt && c.action === 'remind') await findRequest(tx, a, c.id);
        if (receipt && (c.action === 'revoke' || c.action === 'withdraw')) {
          const revoked = await tx.documentAccessGrant.findFirst({
            where: {
              id: c.id,
              ...scope(a),
              revokedAt: { not: null },
              version: { document: ownership(a) },
            },
          });
          if (!revoked) throw missing();
        }
        const result = await present(tx, a, c.action, ids);
        // Never persist a response containing private metadata or replay a different version.
        const outcome = hash(result);
        if (receipt && receipt.outcome !== outcome) throw conflict();
        if (!previous)
          await tx.documentReceipt.create({
            data: { id, digest, resultIds: JSON.stringify({ ids, outcome }) },
          });
        return { replay: !!previous, result };
      }),
    file: (
      identity: Identity,
      kind: string,
      id: string,
      fileId: string,
      preview: boolean,
      audit: boolean,
    ) =>
      serializedTransaction(database, async (tx) => {
        const a = await access(tx, identity);
        let leadId = a.realm === 'staff' ? a.lead.id : undefined;
        let targetId = id;
        let file;
        if (kind === 'requests') {
          const row = await findRequest(tx, a, id);
          leadId = row.leadId;
          const v = allowedSubmission(row, a);
          file = v?.files.find(
            (f) =>
              (a.realm === 'staff' && v.document.clientId
                ? handle(id, f.id)
                : f.id) === fileId,
          );
        } else if (kind === 'shared') {
          const g = await findShare(tx, a, id);
          leadId = g.leadId;
          file = g.version.files.find((f) => f.id === fileId);
        } else {
          const d = await findDocument(tx, a, id);
          targetId = d.versions[0]!.id;
          file = d.versions[0]?.files.find((f) => f.id === fileId);
        }
        if (!file) throw missing();
        if (audit)
          await documentEvent(
            tx,
            {
              action: preview ? 'preview' : 'download',
              actorRealm: a.realm,
              actorId: a.id,
              targetId,
              ...(leadId ? { leadId } : {}),
            },
            [],
            email,
          );
        return file;
      }),
  };
}
function receiptId(a: Access, action: Action, id: string, key: string) {
  return hash([
    a.realm,
    a.id,
    a.realm === 'staff' ? a.lead.id : null,
    action,
    id,
    key,
  ]);
}
