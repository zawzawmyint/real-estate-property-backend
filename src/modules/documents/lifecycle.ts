import type { Transaction } from '../../infrastructure/database/transaction.js';
import type { ProducerConfig } from '../email/email.config.js';
import { documentEvent, retireDocumentEvents } from './events.js';

export async function endDocumentAccess(
  tx: Transaction,
  leadId: string,
  actorId: string,
  dealId?: string,
) {
  const grants = await tx.documentAccessGrant.findMany({
    where: {
      leadId,
      revokedAt: null,
      ...(dealId ? { version: { document: { dealId } } } : {}),
    },
    select: { id: true },
  });
  if (grants.length) {
    await tx.documentAccessGrant.updateMany({
      where: { id: { in: grants.map((g) => g.id) } },
      data: { revokedAt: new Date(), revision: { increment: 1 } },
    });
    for (const grant of grants)
      await documentEvent(tx, {
        actorRealm: 'staff',
        actorId,
        leadId,
        action: 'revoked',
        targetId: grant.id,
      });
  }
  await tx.document.updateMany({
    where: { leadId, archivedAt: null, ...(dealId ? { dealId } : {}) },
    data: { archivedAt: new Date(), revision: { increment: 1 } },
  });
  if (dealId) return;
  const ended = await tx.documentRequest.updateManyAndReturn({
    where: { leadId, status: { not: 'cancelled' } },
    data: { status: 'cancelled', revision: { increment: 1 } },
    select: { id: true },
  });
  for (const row of ended)
    await documentEvent(tx, {
      actorRealm: 'staff',
      actorId,
      leadId,
      action: 'cancelled',
      targetId: row.id,
    });
  await retireDocumentEvents(tx, leadId);
}
export async function transferDocuments(
  tx: Transaction,
  leadId: string,
  actorId: string,
  recipients: (string | null)[],
  email: ProducerConfig | null,
) {
  const link = await tx.clientLeadLink.findUnique({ where: { leadId } });
  if (!link) return;
  const linkRevision = link.acceptedInvitationId;
  if (
    !(await tx.documentRequest.count({
      where: { leadId, linkRevision, status: { not: 'cancelled' } },
    })) &&
    !(await tx.documentAccessGrant.count({
      where: { leadId, linkRevision, revokedAt: null },
    }))
  )
    return;
  // Existing grants follow the lead. Pending confirmations must show the new assignee.
  await tx.documentRequest.updateMany({
    where: {
      leadId,
      linkRevision,
      status: { in: ['awaiting_upload', 'rejected'] },
    },
    data: { revision: { increment: 1 } },
  });
  await documentEvent(
    tx,
    {
      actorRealm: 'staff',
      actorId,
      leadId,
      action: 'reassigned',
      targetId: leadId,
      linkRevision,
    },
    recipients,
    email,
  );
}
