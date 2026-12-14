import { randomUUID } from 'node:crypto';
import type { Transaction } from '../../infrastructure/database/transaction.js';
import type { AuditAction } from '../audit-log/audit-log.changes.js';
import { insertEvent } from '../audit-log/audit-log.repository.js';
import type { ProducerConfig } from '../email/email.config.js';
import { queueDocumentEmail } from '../email/email.documents.js';
import {
  documentNotificationTypes,
  notificationRepository,
} from '../notifications/notifications.repository.js';

type Action =
  Extract<AuditAction, `document.${string}`> extends `document.${infer A}`
    ? A
    : never;
export type DocumentEvent = {
  action: Action;
  actorRealm: 'staff' | 'client';
  actorId: string;
  leadId?: string;
  targetId: string;
  linkRevision?: string;
  requestIds?: string[];
};

export async function documentEvent(
  tx: Transaction,
  event: DocumentEvent,
  recipientIds: (string | null)[] = [],
  emailConfig?: ProducerConfig | null,
) {
  const { leadId, actorRealm, actorId, action, targetId, linkRevision } = event;
  const id = randomUUID();
  const staff =
    actorRealm === 'staff'
      ? await tx.user.findUniqueOrThrow({
          where: { id: actorId },
          select: { name: true, role: true },
        })
      : null;

  const targets =
    action === 'requested' && event.requestIds?.length
      ? event.requestIds
      : [targetId];
  for (const reference of targets) {
    await insertEvent(tx, {
      id: reference === targetId ? id : randomUUID(),
      occurredAt: new Date(),
      actorKind: actorRealm,
      actorId,
      actorName: staff?.name ?? null,
      actorRole: staff?.role ?? null,
      entityType: leadId ? 'document' : 'private_library',
      entityId: leadId ?? reference,
      entityLabel: reference,
      action: 'document.' + action,
      changesJson: '[]',
    });
  }
  if (!leadId) return;

  if (action === 'reassigned') {
    recipientIds.push(
      ...(await notificationRepository.retire(
        { leadId, types: documentNotificationTypes },
        tx,
      )),
    );
  }

  if (
    action === 'submitted' ||
    action === 'resubmitted' ||
    action === 'completed'
  ) {
    const type = {
      submitted: 'document_submitted',
      resubmitted: 'document_replaced',
      completed: 'documents_completed',
    } as const;
    const lead = await tx.lead.findUniqueOrThrow({
      where: { id: leadId },
      select: { assignedAgentId: true, stage: true },
    });
    if (lead.stage === 'won' || lead.stage === 'lost') return;
    const recipients = await tx.user.findMany({
      where: lead.assignedAgentId
        ? { id: lead.assignedAgentId, role: 'agent' }
        : { role: { in: ['admin', 'manager'] } },
      select: { id: true },
    });
    for (const recipient of recipients) {
      recipientIds.push(
        await notificationRepository.create(
          {
            recipientId: recipient.id,
            leadId,
            type: type[action],
            occurrenceKey: 'document:' + id,
          },
          tx,
        ),
      );
    }
  }

  if (
    emailConfig?.documentsEnabled &&
    linkRevision &&
    (action === 'requested' ||
      action === 'reminded' ||
      action === 'rejected' ||
      action === 'shared' ||
      action === 'reassigned' ||
      action === 'completed')
  ) {
    await queueDocumentEmail(tx, emailConfig, leadId, id, {
      action,
      linkRevision,
      targetId,
      requestIds: event.requestIds ?? [targetId],
    });
  }
}

export async function retireDocumentEvents(tx: Transaction, leadId: string) {
  await tx.emailNotification.updateMany({
    where: {
      leadId,
      kind: 'CLIENT_DOCUMENT_UPDATE',
      status: { in: ['PENDING', 'ENQUEUED'] },
    },
    data: {
      status: 'SUPPRESSED',
      lastErrorCode: 'EMAIL_CONTEXT_CHANGED',
      terminalAt: new Date(),
      leaseUntil: null,
      leaseToken: null,
    },
  });
  return notificationRepository.retire(
    { leadId, types: documentNotificationTypes },
    tx,
  );
}
