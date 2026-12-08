import type {
  DealListRecord,
  DealRecord,
  ListTotals,
} from './deal-commissions.repository.js';

export const dealStatus = (voidedAt: Date | null) =>
  voidedAt ? 'void' : 'active';

export function dealBalances(deal: DealRecord) {
  let collectedFils = 0n;
  let paidFils = 0n;
  for (const entry of deal.entries) {
    if (entry.voidedAt) continue;
    if (entry.kind === 'receipt') collectedFils += entry.amountFils;
    else paidFils += entry.amountFils;
  }

  return dealBalancesFromTotals(deal, collectedFils, paidFils);
}

export function dealBalancesFromTotals(
  deal: DealListRecord,
  collectedFils: bigint,
  paidFils: bigint,
) {
  const { commissionFils, agentEntitlementFils } = deal;
  const collectionOutstandingFils = commissionFils - collectedFils;
  const agentOutstandingFils = agentEntitlementFils - paidFils;
  const fullyCollected = collectionOutstandingFils === 0n;
  return {
    collectionStatus: fullyCollected
      ? 'fully_received'
      : collectedFils === 0n
        ? 'not_received'
        : 'partially_received',
    paymentStatus: !fullyCollected
      ? 'awaiting_collection'
      : paidFils === 0n
        ? 'ready_to_pay'
        : agentOutstandingFils === 0n
          ? 'fully_paid'
          : 'partially_paid',
    agency: {
      commissionFils,
      collectedFils,
      collectionOutstandingFils,
      agencyRetainedFils: commissionFils - agentEntitlementFils,
    },
    agent: {
      agentEntitlementFils,
      paidFils,
      agentOutstandingFils,
      eligiblePayoutFils:
        fullyCollected && !deal.voidedAt ? agentOutstandingFils : 0n,
    },
  } as const;
}

export type DealBalances = ReturnType<typeof dealBalances>;

export function agentDealItem(deal: DealListRecord, balances: DealBalances) {
  const { agent, collectionStatus, paymentStatus } = balances;
  return {
    id: deal.id,
    version: deal.version,
    status: dealStatus(deal.voidedAt),
    property: { id: deal.propertyId, title: deal.propertyTitle },
    purpose: deal.purpose,
    currency: 'AED',
    closedOn: deal.closedOn,
    agentEntitlementFils: Number(agent.agentEntitlementFils),
    paidFils: Number(agent.paidFils),
    agentOutstandingFils: Number(agent.agentOutstandingFils),
    eligiblePayoutFils: Number(agent.eligiblePayoutFils),
    collectionStatus,
    paymentStatus,
  };
}

export function managerDealItem(deal: DealListRecord, balances: DealBalances) {
  const { agency } = balances;
  return {
    ...agentDealItem(deal, balances),
    leadId: deal.leadId,
    leadLabel: deal.leadLabel,
    agent: { id: deal.agentId, name: deal.agentName },
    dealValueFils: Number(deal.dealValueFils),
    agentShareBps: deal.agentShareBps,
    commissionFils: Number(agency.commissionFils),
    collectedFils: Number(agency.collectedFils),
    collectionOutstandingFils: Number(agency.collectionOutstandingFils),
    agencyRetainedFils: Number(agency.agencyRetainedFils),
    voidedAt: deal.voidedAt?.toISOString() ?? null,
  };
}

type Entry = DealRecord['entries'][number];

function entryItem(entry: Entry) {
  return {
    id: entry.id,
    amountFils: Number(entry.amountFils),
    occurredOn: entry.occurredOn,
    voidedAt: entry.voidedAt?.toISOString() ?? null,
  };
}

export function agentDealDetail(deal: DealRecord) {
  return {
    ...agentDealItem(deal, dealBalances(deal)),
    payouts: deal.entries
      .filter((entry) => entry.kind === 'payout')
      .map(entryItem),
  };
}

export function managerDealDetail(deal: DealRecord) {
  return {
    ...managerDealItem(deal, dealBalances(deal)),
    currentLeadStage: deal.lead.stage,
    voidReason: deal.voidReason,
    replacesDealId: deal.replacesDealId,
    replacedByDealId: deal.replacedByDeal?.id ?? null,
    replacementReason: deal.replacementReason,
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
    entries: deal.entries.map((entry) => ({
      ...entryItem(entry),
      kind: entry.kind,
      reference: entry.reference,
      note: entry.note,
      createdAt: entry.createdAt.toISOString(),
      createdBy: { id: entry.createdById, name: entry.createdByName },
      voidedBy: entry.voidedById
        ? { id: entry.voidedById, name: entry.voidedByName ?? '' }
        : null,
      voidReason: entry.voidReason,
    })),
  };
}

export function summarizeDeals(totals: ListTotals, isAgent: boolean) {
  const ownTotals = {
    agentEntitlementFils: totals.agentEntitlementFils.toString(),
    paidFils: totals.paidFils.toString(),
    agentOutstandingFils: (
      totals.agentEntitlementFils - totals.paidFils
    ).toString(),
    eligiblePayoutFils: totals.eligiblePayoutFils.toString(),
  };
  if (isAgent) return ownTotals;
  return {
    ...ownTotals,
    commissionFils: totals.commissionFils.toString(),
    collectedFils: totals.collectedFils.toString(),
    collectionOutstandingFils: (
      totals.commissionFils - totals.collectedFils
    ).toString(),
    agencyRetainedFils: (
      totals.commissionFils - totals.agentEntitlementFils
    ).toString(),
  };
}
