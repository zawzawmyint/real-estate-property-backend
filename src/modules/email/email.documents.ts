import { createHash } from 'node:crypto';
import type { Transaction } from '../../infrastructure/database/transaction.js';
import type { ProducerConfig } from './email.config.js';
import { createEmailOutbox } from './email.outbox.js';
import { day, type PayloadFor } from './email.types.js';

type Payload = PayloadFor<'CLIENT_DOCUMENT_UPDATE'>;
type Context = Pick<
  Payload,
  'action' | 'linkRevision' | 'targetId' | 'requestIds'
>;

function currentLink(tx: Transaction, leadId: string, linkRevision: string) {
  return tx.clientLeadLink.findFirst({
    where: {
      leadId,
      acceptedInvitationId: linkRevision,
      lead: { stage: { notIn: ['won', 'lost'] } },
      client: { emailVerified: true },
    },
    select: {
      clientId: true,
      client: { select: { email: true } },
      lead: { select: { assignedAgentId: true } },
    },
  });
}

// Snapshot only the event's relevant state. A later review of the same request
// must not make an older rejection or completion eligible again.
async function currentState(tx: Transaction, leadId: string, event: Context) {
  const scope = { leadId, linkRevision: event.linkRevision };
  switch (event.action) {
    case 'reassigned':
      return (await tx.documentRequest.findFirst({
        where: { ...scope, status: { not: 'cancelled' } },
        select: { id: true },
      })) ||
        (await tx.documentAccessGrant.findFirst({
          where: { ...scope, revokedAt: null },
          select: { id: true },
        }))
        ? 'assigned'
        : undefined;
    case 'shared': {
      const share = await tx.documentAccessGrant.findFirst({
        where: {
          ...scope,
          id: event.targetId,
          requestId: null,
          revokedAt: null,
          version: {
            document: {
              leadId,
              archivedAt: null,
              OR: [{ dealId: null }, { deal: { leadId, voidedAt: null } }],
            },
          },
        },
        select: { id: true },
      });
      return share?.id;
    }
    case 'requested': {
      const request = await tx.documentRequest.findFirst({
        where: {
          ...scope,
          id: { in: event.requestIds },
          status: 'awaiting_upload',
          revision: 1,
        },
        select: { id: true },
      });
      return request ? 'awaiting' : undefined;
    }
    case 'completed': {
      const rows = await tx.documentRequest.findMany({
        where: { ...scope, status: { not: 'cancelled' } },
        orderBy: { id: 'asc' },
        select: { id: true, status: true, revision: true },
      });
      if (!rows.length || !rows.every((row) => row.status === 'verified'))
        return;
      return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    }
    case 'reminded':
    case 'rejected': {
      const request = await tx.documentRequest.findFirst({
        where: {
          ...scope,
          id: event.targetId,
          status:
            event.action === 'rejected'
              ? 'rejected'
              : { in: ['awaiting_upload', 'rejected'] },
        },
        select: { revision: true },
      });
      return request?.revision.toString();
    }
  }
}

export async function documentSuppressionReason(
  tx: Transaction,
  leadId: string,
  payload: Payload,
) {
  const link = await currentLink(tx, leadId, payload.linkRevision);
  if (
    !link ||
    link.clientId !== payload.clientId ||
    link.client.email !== payload.to
  )
    return 'EMAIL_RECIPIENT_CHANGED';
  if (
    payload.action === 'reassigned' &&
    link.lead.assignedAgentId !== payload.assignee
  )
    return 'EMAIL_ASSIGNMENT_CHANGED';
  return (await currentState(tx, leadId, payload)) === payload.state
    ? null
    : 'EMAIL_CONTEXT_CHANGED';
}

export async function queueDocumentEmail(
  tx: Transaction,
  config: ProducerConfig,
  leadId: string,
  eventId: string,
  event: Context,
) {
  const link = await currentLink(tx, leadId, event.linkRevision);
  if (!link) return;
  const state = await currentState(tx, leadId, event);
  if (!state) return;

  const now = new Date();
  await createEmailOutbox(config)(tx, {
    kind: 'CLIENT_DOCUMENT_UPDATE',
    templateVersion: 1,
    leadId,
    dedupeKey: 'document:' + eventId,
    createdAt: now,
    nextAttemptAt: now,
    expiresAt: new Date(+now + day),
    payload: {
      action: event.action,
      linkRevision: event.linkRevision,
      targetId: event.targetId,
      requestIds: event.requestIds,
      state,
      clientId: link.clientId,
      assignee:
        event.action === 'reassigned' ? link.lead.assignedAgentId : null,
      to: link.client.email,
      name: 'there',
      brand: config.brand,
      replyTo: config.replyTo,
      publicOrigin: config.origin,
    },
  });
}
