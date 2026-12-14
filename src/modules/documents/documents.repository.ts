import type { Prisma } from '../../generated/prisma/client.js';
import type { Transaction } from '../../infrastructure/database/transaction.js';
import type { Actor } from '../leads/leads.repository.js';
import { requireCurrentStaff } from '../auth/staff-actor.js';
import { AppError } from '../../shared/errors/app-error.js';
import { createHash } from 'node:crypto';

export const missing = () =>
  new AppError(404, 'NOT_FOUND', 'Document resource not found');
export const conflict = () =>
  new AppError(
    409,
    'DOCUMENT_CONFLICT',
    'Refresh and check the current document status',
  );
export type Identity =
  | { realm: 'staff'; leadId: string; staff: Actor }
  | { realm: 'client'; id: string; sessionId: string };
const leadSelect = {
  id: true,
  stage: true,
  assignedAgentId: true,
  assignedAgentNameSnapshot: true,
  propertyTitleSnapshot: true,
  clientLink: {
    select: {
      acceptedInvitationId: true,
      clientId: true,
      client: { select: { name: true } },
    },
  },
} as const;
type Lead = Prisma.LeadGetPayload<{ select: typeof leadSelect }>;
export type Access =
  | { realm: 'staff'; role: Actor['role']; id: string; lead: Lead }
  | { realm: 'client'; role: 'client'; id: string; links: string[] };
export const active = (lead: Lead) => !['lost', 'won'].includes(lead.stage);
export const hash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function access(
  tx: Transaction,
  identity: Identity,
): Promise<Access> {
  if (identity.realm === 'staff') {
    const actor = await requireCurrentStaff(identity.staff, tx);
    const lead = await tx.lead.findUnique({
      where: { id: identity.leadId },
      select: leadSelect,
    });
    if (
      !lead ||
      (actor.role === 'agent' &&
        (!active(lead) || lead.assignedAgentId !== actor.id))
    )
      throw missing();
    return { realm: 'staff', role: actor.role, id: actor.id, lead };
  }
  const client = await tx.clientSession.findFirst({
    where: {
      id: identity.sessionId,
      userId: identity.id,
      expiresAt: { gt: new Date() },
      user: { emailVerified: true },
    },
    select: {
      user: {
        select: {
          leadLinks: {
            where: { lead: { stage: { notIn: ['lost', 'won'] } } },
            select: { acceptedInvitationId: true },
          },
        },
      },
    },
  });
  if (!client)
    throw new AppError(401, 'UNAUTHENTICATED', 'Client sign-in required');
  return {
    realm: 'client',
    role: 'client',
    id: identity.id,
    links: client.user.leadLinks.map((l) => l.acceptedInvitationId),
  };
}

export function scope(a: Access) {
  return a.realm === 'client'
    ? { linkRevision: { in: a.links } }
    : {
        leadId: a.lead.id,
        linkRevision: a.lead.clientLink?.acceptedInvitationId ?? '',
      };
}
export function ownership(a: Access): Prisma.DocumentWhereInput {
  if (a.realm === 'client') return { clientId: a.id };
  return {
    leadId: a.lead.id,
    withdrawnAt: null,
    ...(a.role === 'agent'
      ? {
          archivedAt: null,
          OR: [{ dealId: null }, { deal: { agentId: a.id, voidedAt: null } }],
        }
      : {}),
  };
}
export const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
const files = { orderBy: { ordinal: 'asc' } } as const;
const versionInclude = { document: true, files } as const;
export const requestInclude = {
  lead: { select: leadSelect },
  submission: { include: versionInclude },
  grants: { where: { revokedAt: null } },
} as const;
export const shareInclude = {
  lead: { select: leadSelect },
  version: { include: versionInclude },
} as const;
export const documentInclude = {
  deal: { select: { voidedAt: true } },
  versions: { orderBy: { revision: 'desc' }, take: 1, include: { files } },
} as const;
type Version = Prisma.DocumentVersionGetPayload<{
  include: typeof versionInclude;
}>;
type RequestRow = Prisma.DocumentRequestGetPayload<{
  include: typeof requestInclude;
}>;
type Grant = Prisma.DocumentAccessGrantGetPayload<{
  include: typeof shareInclude;
}>;
type Doc = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;
export function context(lead: Lead) {
  return {
    enquiryLabel: [lead.propertyTitleSnapshot, '#' + hash(lead.id).slice(0, 8)]
      .filter(Boolean)
      .join(' · '),
    agentDisplayName: lead.assignedAgentNameSnapshot,
  };
}
export function allowedSubmission(row: RequestRow, a: Access) {
  const v = row.submission;
  if (!v || row.status === 'cancelled') return null;
  if (v.document.clientId) {
    if (
      !row.grants.some(
        (g) =>
          g.linkRevision === row.linkRevision &&
          g.versionId === v.id &&
          g.leadId === row.leadId,
      )
    )
      return null;
  } else if (a.realm === 'client' && v.uploaderRole !== 'client') return null;
  return v;
}
export const handle = (requestId: string, fileId: string) =>
  hash([requestId, fileId])
    .slice(0, 32)
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-4$3-8$4-$5');
export function versionDto(v: Version, redactFor?: string) {
  return {
    ...(redactFor
      ? { submissionId: handle(redactFor, v.id) }
      : { documentId: v.documentId, versionId: v.id }),
    type: v.document.type,
    label: v.document.label,
    createdAt: v.createdAt,
    uploaderRole: v.uploaderRole,
    files: v.files.map((f) => ({
      fileId: redactFor ? handle(redactFor, f.id) : f.id,
      displayName:
        'file-' +
        (f.ordinal + 1) +
        '.' +
        (f.mediaType === 'application/pdf'
          ? 'pdf'
          : f.mediaType === 'image/png'
            ? 'png'
            : 'jpg'),
      mediaType: f.mediaType,
      bytes: f.bytes,
    })),
  };
}
export function dubaiToday() {
  return new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);
}
export function requestDto(row: RequestRow, a: Access) {
  const v = allowedSubmission(row, a);
  const waiting = ['awaiting_upload', 'rejected'].includes(row.status);
  const staff = a.realm === 'staff';
  const actions: string[] = [];
  if (active(row.lead)) {
    if (waiting) actions.push('submit');
    if (staff && waiting) actions.push('remind');
    if (staff && row.status === 'pending_review') actions.push('review');
    if (staff && (waiting || row.status === 'pending_review'))
      actions.push('cancel');
  }
  if (v) actions.push('download');
  return {
    id: row.id,
    revision: row.revision,
    status: row.status,
    type: row.type,
    label: row.label,
    dueDate: row.dueDate,
    message: row.message,
    rejectionReason: row.status === 'rejected' ? row.rejectionReason : null,
    overdue: waiting && !!row.dueDate && row.dueDate < dubaiToday(),
    submission: v
      ? versionDto(v, staff && v.document.clientId ? row.id : undefined)
      : null,
    allowedActions: actions,
    reviewedAt: row.reviewedAt,
    ...(!staff ? context(row.lead) : {}),
  };
}
export function shareDto(g: Grant) {
  return {
    shareId: g.id,
    version: versionDto(g.version),
    ...context(g.lead),
    sharedAt: g.createdAt,
    revision: g.revision,
  };
}
export async function docDto(tx: Transaction, a: Access, d: Doc) {
  const v = d.versions[0]!;
  const grants = await tx.documentAccessGrant.findMany({
    where: {
      ...scope(a),
      version: { documentId: d.id },
      revokedAt: null,
      ...(a.realm === 'staff' ? { requestId: null } : {}),
    },
    include: { lead: { select: leadSelect } },
  });
  const version = versionDto({ ...v, document: d });
  if (a.realm === 'client')
    return {
      currentVersion: version,
      revision: d.revision,
      grants: grants.map((g) => ({
        grantId: g.id,
        versionId: g.versionId,
        ...context(g.lead),
        sharedAt: g.createdAt,
        revision: g.revision,
      })),
    };
  const share = grants[0];
  const actions = ['download'];
  if (active(a.lead) && !d.archivedAt && !d.deal?.voidedAt) {
    if (!share) actions.push('replace');
    if (a.lead.clientLink) actions.push(share ? 'withdraw' : 'share');
  }
  return {
    version,
    revision: d.revision,
    dealId: d.dealId,
    activeShareId: share?.id ?? null,
    activeShareRevision: share?.revision ?? null,
    allowedActions: actions,
  };
}
export async function findRequest(tx: Transaction, a: Access, id: string) {
  const row = await tx.documentRequest.findFirst({
    where: { ...scope(a), id },
    include: requestInclude,
  });
  if (!row) throw missing();
  return row;
}
export async function findDocument(tx: Transaction, a: Access, id: string) {
  const row = await tx.document.findFirst({
    where: { ...ownership(a), id },
    include: documentInclude,
  });
  if (!row) throw missing();
  return row;
}
export async function findShare(tx: Transaction, a: Access, id: string) {
  const row = await tx.documentAccessGrant.findFirst({
    where: {
      ...scope(a),
      id,
      requestId: null,
      revokedAt: null,
      ...(a.realm === 'staff' ? { version: { document: ownership(a) } } : {}),
    },
    include: shareInclude,
  });
  if (!row) throw missing();
  return row;
}
export async function list(
  tx: Transaction,
  a: Access,
  kind: string,
  page: number,
  pageSize: number,
) {
  const paging = {
    skip: (page - 1) * pageSize,
    take: pageSize,
    orderBy: [...orderBy],
  };
  const base = {
    page,
    pageSize,
    ...(a.realm === 'staff'
      ? {
          linkRevision: a.lead.clientLink?.acceptedInvitationId ?? null,
          clientName: a.lead.clientLink?.client.name ?? null,
          writable: active(a.lead),
        }
      : {}),
  };
  if (kind === 'requests') {
    const where = scope(a);
    const rows = await tx.documentRequest.findMany({
      where,
      ...paging,
      include: requestInclude,
    });
    const total = await tx.documentRequest.count({ where });
    const verified = await tx.documentRequest.count({
      where: { ...where, status: 'verified' },
    });
    const required = await tx.documentRequest.count({
      where: { ...where, status: { not: 'cancelled' } },
    });
    return {
      ...base,
      total,
      verified,
      required,
      items: rows.map((r) => requestDto(r, a)),
    };
  }
  if (kind === 'shared') {
    const where = { ...scope(a), requestId: null, revokedAt: null };
    const rows = await tx.documentAccessGrant.findMany({
      where,
      ...paging,
      include: shareInclude,
    });
    return {
      ...base,
      total: await tx.documentAccessGrant.count({ where }),
      items: rows.map(shareDto),
    };
  }
  const where = ownership(a);
  const eligibleDeal =
    a.realm === 'staff' && active(a.lead)
      ? await tx.deal.findFirst({
          where: {
            leadId: a.lead.id,
            voidedAt: null,
            ...(a.role === 'agent' ? { agentId: a.id } : {}),
          },
          select: { id: true },
        })
      : null;
  const rows = await tx.document.findMany({
    where,
    ...paging,
    include: documentInclude,
  });
  return {
    ...base,
    ...(a.realm === 'staff'
      ? { eligibleDealId: eligibleDeal?.id ?? null }
      : {}),
    total: await tx.document.count({ where }),
    items: await Promise.all(rows.map((d) => docDto(tx, a, d))),
  };
}
