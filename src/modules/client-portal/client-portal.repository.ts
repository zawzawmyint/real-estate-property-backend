import type { Prisma } from '../../generated/prisma/client.js';
import type { Transaction } from '../../infrastructure/database/transaction.js';
import { summarySelect } from '../properties/properties.repository.js';
import type { Page, ViewingQuery } from './client-portal.schema.js';

const visible = { publishingState: 'published', availability: 'available' };
const issuerSelect = {
  id: true,
  role: true,
  disabled: true,
  banned: true,
} as const;
const leadSelect = {
  id: true,
  email: true,
  version: true,
  assignedAgentId: true,
  clientLink: { select: { clientId: true } },
} as const;
const invitationSelect = {
  id: true,
  leadId: true,
  leadVersion: true,
  recipientEmail: true,
  expiresAt: true,
  status: true,
  issuer: { select: issuerSelect },
  link: { select: { clientId: true } },
} as const;

export const portalRepository = {
  savedIds(db: Transaction, clientId: string, limit: number) {
    return db.clientSavedProperty.findMany({
      where: { clientId },
      select: { propertyId: true },
      orderBy: { propertyId: 'asc' },
      take: limit,
    });
  },

  lockClient(tx: Transaction, clientId: string) {
    return tx.$executeRaw`UPDATE ClientUser SET id=id WHERE id=${clientId}`;
  },

  lockLead(tx: Transaction, leadId: string) {
    return tx.$executeRaw`UPDATE Lead SET version=version WHERE id=${leadId}`;
  },

  lockInvitation(tx: Transaction, digest: string) {
    return tx.$executeRaw`UPDATE ClientLeadInvitation SET id=id WHERE tokenDigest=${digest}`;
  },

  saved(tx: Transaction, clientId: string, propertyId: string) {
    return tx.clientSavedProperty.findUnique({
      where: { clientId_propertyId: { clientId, propertyId } },
      select: { propertyId: true },
    });
  },

  countSaved(tx: Transaction, clientId: string) {
    return tx.clientSavedProperty.count({ where: { clientId } });
  },

  publicProperty(tx: Transaction, propertyId: string) {
    return tx.property.findFirst({
      where: { id: propertyId, ...visible },
      select: { id: true },
    });
  },

  addSave(tx: Transaction, clientId: string, propertyId: string) {
    return tx.clientSavedProperty.create({ data: { clientId, propertyId } });
  },

  removeSave(tx: Transaction, clientId: string, propertyId: string) {
    return tx.clientSavedProperty.deleteMany({
      where: { clientId, propertyId },
    });
  },

  async listSaved(tx: Transaction, clientId: string, { page, pageSize }: Page) {
    const where = { clientId };
    const total = await tx.clientSavedProperty.count({ where });
    const skip = (page - 1) * pageSize;
    if (skip >= total) return { total, rows: [], properties: [] };
    const rows = await tx.clientSavedProperty.findMany({
      where,
      select: { propertyId: true, savedAt: true },
      skip,
      take: pageSize,
      orderBy: [{ savedAt: 'desc' }, { propertyId: 'asc' }],
    });
    const properties = await tx.property.findMany({
      where: { id: { in: rows.map((row) => row.propertyId) }, ...visible },
      select: {
        ...summarySelect,
        photos: { ...summarySelect.photos, take: 1 },
      },
    });
    return { total, rows, properties };
  },

  async listViewings(
    tx: Transaction,
    clientId: string,
    { page, pageSize, scope }: ViewingQuery,
    now: Date,
  ) {
    const upcoming = scope === 'upcoming';
    const where: Prisma.ViewingWhereInput = {
      lead: { clientLink: { is: { clientId } } },
      ...(upcoming
        ? { status: 'scheduled', startsAt: { gte: now } }
        : {
            OR: [
              { startsAt: { lt: now } },
              { status: { in: ['completed', 'cancelled'] } },
            ],
          }),
    };
    const direction = upcoming ? 'asc' : 'desc';
    const total = await tx.viewing.count({ where });
    const skip = (page - 1) * pageSize;
    if (skip >= total) return { total, rows: [] };
    const rows = await tx.viewing.findMany({
      where,
      select: {
        id: true,
        propertyTitleSnapshot: true,
        propertyLocationSnapshot: true,
        startsAt: true,
        endsAt: true,
        status: true,
        property: {
          select: { id: true, publishingState: true, availability: true },
        },
      },
      orderBy: [{ startsAt: direction }, { id: direction }],
      skip,
      take: pageSize,
    });
    return { total, rows };
  },

  lead(tx: Transaction, leadId: string) {
    return tx.lead.findUnique({ where: { id: leadId }, select: leadSelect });
  },

  pending(tx: Transaction, leadId: string) {
    return tx.clientLeadInvitation.findFirst({
      where: { leadId, status: 'pending' },
      select: invitationSelect,
    });
  },

  stage(
    tx: Transaction,
    leadId: string,
    issuerId: string,
    leadVersion: number,
    recipientEmail: string,
    tokenDigest: string,
    expiresAt: Date,
  ) {
    return tx.clientLeadInvitation.create({
      data: {
        leadId,
        issuerId,
        leadVersion,
        recipientEmail,
        tokenDigest,
        status: 'staged',
        expiresAt,
      },
      select: { id: true },
    });
  },

  candidate(tx: Transaction, tokenDigest: string) {
    return tx.clientLeadInvitation.findUnique({
      where: { tokenDigest },
      select: invitationSelect,
    });
  },

  discard(tx: Transaction, id: string) {
    return tx.clientLeadInvitation.deleteMany({
      where: { id, status: 'staged' },
    });
  },

  async activate(tx: Transaction, leadId: string, id: string, now: Date) {
    await tx.clientLeadInvitation.updateMany({
      where: { leadId, status: 'pending' },
      data: { status: 'superseded', supersededAt: now },
    });
    await tx.clientLeadInvitation.update({
      where: { id },
      data: { status: 'pending', sentAt: now },
    });
  },

  revoke(tx: Transaction, leadId: string, id?: string) {
    return tx.clientLeadInvitation.updateMany({
      where: {
        leadId,
        ...(id ? { id } : {}),
        status: { in: ['staged', 'pending'] },
      },
      data: { status: 'revoked', revokedAt: new Date() },
    });
  },

  client(tx: Transaction, id: string) {
    return tx.clientUser.findUnique({
      where: { id },
      select: { email: true, emailVerified: true },
    });
  },

  async accept(
    tx: Transaction,
    leadId: string,
    clientId: string,
    invitationId: string,
    now: Date,
  ) {
    await tx.clientLeadLink.create({
      data: { leadId, clientId, acceptedInvitationId: invitationId },
    });
    await tx.clientLeadInvitation.update({
      where: { id: invitationId },
      data: { status: 'accepted', acceptedAt: now },
    });
  },

  unlink(tx: Transaction, leadId: string) {
    return tx.clientLeadLink.deleteMany({ where: { leadId } });
  },
};
