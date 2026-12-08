import { Prisma } from '../../generated/prisma/client.js';
import type { Transaction } from '../../infrastructure/database/transaction.js';
import type { Actor } from '../leads/leads.repository.js';
import type {
  EntryInput,
  ListQuery,
  UpdateInput,
} from './deal-commissions.schema.js';

export type EntryKind = 'receipt' | 'payout';

export type MutationReceipt = {
  dealId: string;
  version: number;
  entryId?: string;
  replacesDealId?: string;
  sourceVersion?: number;
};

const balancesSelect = {
  kind: true,
  amountFils: true,
  voidedAt: true,
} satisfies Prisma.CommissionEntrySelect;

const entrySelect = {
  ...balancesSelect,
  id: true,
  occurredOn: true,
  reference: true,
  note: true,
  createdAt: true,
  createdById: true,
  createdByName: true,
  voidedById: true,
  voidedByName: true,
  voidReason: true,
} satisfies Prisma.CommissionEntrySelect;

const termsSelect = {
  id: true,
  version: true,
  leadId: true,
  leadLabel: true,
  propertyId: true,
  propertyTitle: true,
  agentId: true,
  agentName: true,
  purpose: true,
  dealValueFils: true,
  closedOn: true,
  commissionFils: true,
  agentShareBps: true,
  agentEntitlementFils: true,
  voidedAt: true,
} satisfies Prisma.DealSelect;

const detailSelect = {
  ...termsSelect,
  lead: { select: { stage: true } },
  voidReason: true,
  replacesDealId: true,
  replacedByDeal: { select: { id: true } },
  replacementReason: true,
  createdAt: true,
  updatedAt: true,
  entries: {
    orderBy: [{ occurredOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: entrySelect,
  },
} satisfies Prisma.DealSelect;

export type DealRecord = Prisma.DealGetPayload<{ select: typeof detailSelect }>;
export type DealListRecord = Prisma.DealGetPayload<{
  select: typeof termsSelect;
}>;

export type ListTotals = {
  commissionFils: bigint;
  collectedFils: bigint;
  agentEntitlementFils: bigint;
  paidFils: bigint;
  eligiblePayoutFils: bigint;
};

type SummaryChunk = { count: string } & Record<keyof ListTotals, string>;
type PageBalance = { id: string; collectedFils: string; paidFils: string };

function matchedDealBalances(query: ListQuery, agentId: string | undefined) {
  const scope = [
    query.status === 'active'
      ? Prisma.sql`d.voidedAt IS NULL`
      : Prisma.sql`d.voidedAt IS NOT NULL`,
  ];
  if (agentId) scope.push(Prisma.sql`d.agentId = ${agentId}`);
  if (query.closedFrom)
    scope.push(Prisma.sql`d.closedOn >= ${query.closedFrom}`);
  if (query.closedTo) scope.push(Prisma.sql`d.closedOn <= ${query.closedTo}`);

  const filters = [Prisma.sql`1 = 1`];
  if (query.collectionStatus)
    filters.push(Prisma.sql`collectionStatus = ${query.collectionStatus}`);
  if (query.paymentStatus)
    filters.push(Prisma.sql`paymentStatus = ${query.paymentStatus}`);

  return Prisma.sql`
    WITH balances AS (
      SELECT d.id, d.closedOn, d.commissionFils, d.agentEntitlementFils, d.voidedAt,
        SUM(CASE WHEN e.kind = 'receipt' THEN e.amountFils ELSE 0 END) AS collectedFils,
        SUM(CASE WHEN e.kind = 'payout' THEN e.amountFils ELSE 0 END) AS paidFils
      FROM Deal d
      LEFT JOIN CommissionEntry e ON e.dealId = d.id AND e.voidedAt IS NULL
      WHERE ${Prisma.join(scope, ' AND ')}
      GROUP BY d.id
    ), states AS (
      SELECT *,
        CASE
          WHEN collectedFils = commissionFils THEN 'fully_received'
          WHEN collectedFils = 0 THEN 'not_received'
          ELSE 'partially_received'
        END AS collectionStatus,
        CASE
          WHEN collectedFils <> commissionFils THEN 'awaiting_collection'
          WHEN paidFils = 0 THEN 'ready_to_pay'
          WHEN paidFils = agentEntitlementFils THEN 'fully_paid'
          ELSE 'partially_paid'
        END AS paymentStatus
      FROM balances
    ), matched AS (
      SELECT * FROM states WHERE ${Prisma.join(filters, ' AND ')}
    )
  `;
}

type ConfirmedTerms = {
  propertyId: string;
  propertyTitle: string;
  agentId: string;
  agentName: string;
  purpose: UpdateInput['purpose'];
  dealValueFils: bigint;
  closedOn: string;
  commissionFils: bigint;
  agentShareBps: number;
  agentEntitlementFils: bigint;
};

function mapTerms(terms: ConfirmedTerms) {
  return {
    propertyId: terms.propertyId,
    propertyTitle: terms.propertyTitle,
    agentId: terms.agentId,
    agentName: terms.agentName,
    purpose: terms.purpose,
    dealValueFils: terms.dealValueFils,
    closedOn: terms.closedOn,
    commissionFils: terms.commissionFils,
    agentShareBps: terms.agentShareBps,
    agentEntitlementFils: terms.agentEntitlementFils,
  };
}

export const dealRepository = {
  lockMutation(tx: Transaction, submissionId: string, actorId: string) {
    // Reserve SQLite's writer before authorization/balance reads, including when the key is new.
    return tx.$executeRaw`UPDATE DealMutationReceipt SET version = version WHERE actorId = ${actorId} AND submissionId = ${submissionId}`;
  },

  readMutationReceipt(tx: Transaction, actorId: string, submissionId: string) {
    return tx.dealMutationReceipt.findUnique({
      where: { actorId_submissionId: { actorId, submissionId } },
      select: {
        intentHash: true,
        dealId: true,
        version: true,
        entryId: true,
        sourceId: true,
        sourceVersion: true,
      },
    });
  },

  saveMutationReceipt(
    tx: Transaction,
    actorId: string,
    submissionId: string,
    intentHash: string,
    receipt: MutationReceipt,
  ) {
    return tx.dealMutationReceipt.create({
      data: {
        actorId,
        submissionId,
        intentHash,
        dealId: receipt.dealId,
        version: receipt.version,
        entryId: receipt.entryId ?? null,
        sourceId: receipt.replacesDealId ?? null,
        sourceVersion: receipt.sourceVersion ?? null,
      },
      select: { submissionId: true },
    });
  },

  find(tx: Transaction, id: string, actor: Actor) {
    return tx.deal.findFirst({
      where: { id, ...(actor.role === 'agent' ? { agentId: actor.id } : {}) },
      select: detailSelect,
    });
  },

  async list(tx: Transaction, query: ListQuery, actor: Actor) {
    const agentId = actor.role === 'agent' ? actor.id : query.agentId;
    const matched = matchedDealBalances(query, agentId);
    const offset = (query.page - 1) * query.pageSize;
    const page = await tx.$queryRaw<PageBalance[]>(Prisma.sql`
      ${matched}
      SELECT id, CAST(collectedFils AS TEXT) AS collectedFils, CAST(paidFils AS TEXT) AS paidFils
      FROM matched ORDER BY closedOn DESC, id ASC
      LIMIT ${query.pageSize} OFFSET ${offset}
    `);

    // One million max-sized deals sum to at most 10^18 fils per chunk, within SQLite's
    // integer range. Transfer exact decimal strings and combine chunks with BigInt.
    const chunks = await tx.$queryRaw<SummaryChunk[]>(Prisma.sql`
      ${matched}, numbered AS (
        SELECT *, ROW_NUMBER() OVER () AS position FROM matched
      )
      SELECT CAST(COUNT(*) AS TEXT) AS count,
        CAST(SUM(CASE WHEN voidedAt IS NULL THEN commissionFils ELSE 0 END) AS TEXT) AS commissionFils,
        CAST(SUM(CASE WHEN voidedAt IS NULL THEN collectedFils ELSE 0 END) AS TEXT) AS collectedFils,
        CAST(SUM(CASE WHEN voidedAt IS NULL THEN agentEntitlementFils ELSE 0 END) AS TEXT) AS agentEntitlementFils,
        CAST(SUM(CASE WHEN voidedAt IS NULL THEN paidFils ELSE 0 END) AS TEXT) AS paidFils,
        CAST(SUM(CASE WHEN voidedAt IS NULL AND collectionStatus = 'fully_received'
          THEN agentEntitlementFils - paidFils ELSE 0 END) AS TEXT) AS eligiblePayoutFils
      FROM numbered GROUP BY (position - 1) / 1000000
    `);

    let total = 0;
    const totals: ListTotals = {
      commissionFils: 0n,
      collectedFils: 0n,
      agentEntitlementFils: 0n,
      paidFils: 0n,
      eligiblePayoutFils: 0n,
    };
    for (const chunk of chunks) {
      total += Number(chunk.count);
      totals.commissionFils += BigInt(chunk.commissionFils);
      totals.collectedFils += BigInt(chunk.collectedFils);
      totals.agentEntitlementFils += BigInt(chunk.agentEntitlementFils);
      totals.paidFils += BigInt(chunk.paidFils);
      totals.eligiblePayoutFils += BigInt(chunk.eligiblePayoutFils);
    }

    if (page.length === 0) return { items: [], total, totals };
    const pageBalances = new Map(page.map((row) => [row.id, row]));
    const deals = await tx.deal.findMany({
      where: { id: { in: page.map(({ id }) => id) } },
      orderBy: [{ closedOn: 'desc' }, { id: 'asc' }],
      select: termsSelect,
    });
    const items = deals.map((deal) => {
      const balance = pageBalances.get(deal.id)!;
      return {
        deal,
        collectedFils: BigInt(balance.collectedFils),
        paidFils: BigInt(balance.paidFils),
      };
    });
    return { items, total, totals };
  },

  lead(tx: Transaction, id: string) {
    return tx.lead.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        stage: true,
        purpose: true,
        version: true,
        dealSlot: {
          select: {
            currentDeal: {
              select: { id: true, version: true, voidedAt: true },
            },
          },
        },
      },
    });
  },

  property(tx: Transaction, id: string) {
    return tx.property.findUnique({
      where: { id },
      select: { id: true, title: true, purpose: true },
    });
  },

  activeAgent(tx: Transaction, id: string) {
    return tx.user.findFirst({
      where: {
        id,
        role: 'agent',
        disabled: false,
        OR: [{ banned: false }, { banned: null }],
      },
      select: { id: true, name: true },
    });
  },

  create(
    tx: Transaction,
    actor: Actor,
    lead: { id: string; name: string },
    terms: ConfirmedTerms,
    correction?: { dealId: string; reason: string },
  ) {
    return tx.deal.create({
      data: {
        ...mapTerms(terms),
        leadId: lead.id,
        leadLabel: lead.name,
        createdById: actor.id,
        replacesDealId: correction?.dealId ?? null,
        replacementReason: correction?.reason ?? null,
      },
      select: { id: true, version: true },
    });
  },

  createSlot(tx: Transaction, leadId: string, dealId: string) {
    return tx.dealSlot.create({
      data: { leadId, currentDealId: dealId },
      select: { leadId: true },
    });
  },

  advanceSlot(tx: Transaction, leadId: string, dealId: string) {
    return tx.dealSlot.update({
      where: { leadId },
      data: { currentDealId: dealId },
      select: { leadId: true },
    });
  },

  updateTerms(
    tx: Transaction,
    id: string,
    label: string,
    terms: ConfirmedTerms,
  ) {
    return tx.deal.update({
      where: { id },
      data: { ...mapTerms(terms), leadLabel: label, version: { increment: 1 } },
      select: { version: true },
    });
  },

  recordEntry(
    tx: Transaction,
    dealId: string,
    kind: EntryKind,
    actor: Actor,
    input: EntryInput,
  ) {
    return tx.commissionEntry.create({
      data: {
        dealId,
        kind,
        amountFils: BigInt(input.amountFils),
        occurredOn: input.occurredOn,
        reference: input.reference ?? null,
        note: input.note ?? null,
        createdById: actor.id,
        createdByName: actor.name,
      },
      select: { id: true },
    });
  },

  voidEntry(
    tx: Transaction,
    id: string,
    actor: Actor,
    reason: string,
    now: Date,
  ) {
    return tx.commissionEntry.update({
      where: { id },
      data: {
        voidedAt: now,
        voidedById: actor.id,
        voidedByName: actor.name,
        voidReason: reason,
      },
      select: { id: true },
    });
  },

  voidDeal(
    tx: Transaction,
    id: string,
    actor: Actor,
    reason: string,
    now: Date,
  ) {
    return tx.deal.update({
      where: { id },
      data: {
        voidedAt: now,
        voidedById: actor.id,
        voidReason: reason,
        version: { increment: 1 },
      },
      select: { version: true },
    });
  },

  incrementVersion(tx: Transaction, id: string) {
    return tx.deal.update({
      where: { id },
      data: { version: { increment: 1 } },
      select: { version: true },
    });
  },
};
