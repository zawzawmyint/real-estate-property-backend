import { endDocumentAccess } from '../documents/lifecycle.js';
import { createHash } from 'node:crypto';
import {
  serializedTransaction,
  type Database,
  type Transaction,
} from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import { recordDealAudit } from '../audit-log/audit-log.events.js';
import { requireCurrentStaff } from '../auth/staff-actor.js';
import type { Actor } from '../leads/leads.repository.js';
import {
  agentDealDetail,
  agentDealItem,
  dealBalances,
  dealBalancesFromTotals,
  dealStatus,
  managerDealDetail,
  managerDealItem,
  summarizeDeals,
} from './deal-commissions.dto.js';
import {
  dealRepository as repository,
  type DealRecord,
  type EntryKind,
  type MutationReceipt,
} from './deal-commissions.repository.js';
import {
  invalidInput,
  type CreateInput,
  type EntryInput,
  type ListQuery,
  type ReplacementInput,
  type UpdateInput,
  type VoidInput,
} from './deal-commissions.schema.js';

const conflict = (code: string, message: string) =>
  new AppError(409, code, message);
const notFound = (resource: string) =>
  new AppError(404, 'NOT_FOUND', `${resource} not found`);
const forbidden = () => new AppError(403, 'FORBIDDEN', 'Access denied');

const dubaiDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dubai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function currentBusinessDate(now: Date) {
  const parts = Object.fromEntries(
    dubaiDate.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function ensureVersion(current: number, expected: number) {
  if (current !== expected)
    throw conflict('CONFLICT', 'The record changed. Refresh and try again.');
}

function ensureActive(deal: DealRecord) {
  if (deal.voidedAt) throw conflict('DEAL_VOID', 'The deal is void.');
}

function ensureEmpty(deal: DealRecord) {
  const { agency, agent } = dealBalances(deal);
  if (agency.collectedFils !== 0n || agent.paidFils !== 0n)
    throw conflict(
      'DEAL_NOT_EMPTY',
      'The deal still contains active financial entries.',
    );
}

async function getDeal(tx: Transaction, id: string, actor: Actor) {
  const deal = await repository.find(tx, id, actor);
  if (!deal) throw notFound('Deal');
  return deal;
}

async function getLead(tx: Transaction, id: string) {
  const lead = await repository.lead(tx, id);
  if (!lead) throw notFound('Lead');
  return lead;
}

type Lead = Awaited<ReturnType<typeof getLead>>;

function ensureWonLead(lead: Lead, expectedLeadVersion: number) {
  ensureVersion(lead.version, expectedLeadVersion);
  if (lead.stage !== 'won')
    throw conflict('LEAD_NOT_WON', 'The lead must be Won.');
}

async function confirmTerms(
  tx: Transaction,
  lead: Lead,
  input: Omit<UpdateInput, 'submissionId' | 'expectedVersion'>,
  now: Date,
) {
  if (input.closedOn > currentBusinessDate(now))
    throw invalidInput('Closing date cannot be in the future.');

  const property = await repository.property(tx, input.propertyId);
  if (!property) throw notFound('Property');
  const agent = await repository.activeAgent(tx, input.agentId);
  if (!agent) throw invalidInput('Select an active Agent.');
  if (input.purpose !== lead.purpose || input.purpose !== property.purpose)
    throw invalidInput('Deal purpose must match the lead and property.');

  const commissionFils = BigInt(input.commissionFils);
  const agentEntitlementFils =
    (commissionFils * BigInt(input.agentShareBps) + 5000n) / 10000n;
  if (agentEntitlementFils === 0n)
    throw invalidInput('The agent share rounds to zero fils.');

  return {
    propertyId: property.id,
    propertyTitle: property.title,
    agentId: agent.id,
    agentName: agent.name,
    purpose: input.purpose,
    dealValueFils: BigInt(input.dealValueFils),
    closedOn: input.closedOn,
    commissionFils,
    agentShareBps: input.agentShareBps,
    agentEntitlementFils,
  };
}

function validateEntry(
  deal: DealRecord,
  kind: EntryKind,
  input: EntryInput,
  now: Date,
) {
  if (
    input.occurredOn < deal.closedOn ||
    input.occurredOn > currentBusinessDate(now)
  )
    throw invalidInput(
      'Entry date must be between the closing date and today.',
    );

  const balances = dealBalances(deal);
  const amount = BigInt(input.amountFils);
  if (kind === 'receipt') {
    if (amount > balances.agency.collectionOutstandingFils)
      throw conflict(
        'AMOUNT_EXCEEDS_BALANCE',
        'Receipt exceeds the remaining agency commission.',
      );
    return;
  }

  if (balances.collectionStatus !== 'fully_received')
    throw conflict(
      'COMMISSION_NOT_COLLECTED',
      'Full agency collection is required before recording an agent payment.',
    );
  if (amount > balances.agent.eligiblePayoutFils)
    throw conflict(
      'AMOUNT_EXCEEDS_BALANCE',
      'Payment exceeds the remaining agent entitlement.',
    );
  if (
    deal.entries.some(
      (entry) =>
        entry.kind === 'receipt' &&
        !entry.voidedAt &&
        entry.occurredOn > input.occurredOn,
    )
  )
    throw invalidInput(
      'Payment date must be on or after the last active receipt date.',
    );
}

export function createDealService(
  database: Database,
  clock = () => new Date(),
) {
  function mutate(
    identity: Actor,
    operation: readonly string[],
    input: { submissionId: string },
    perform: (
      tx: Transaction,
      actor: Actor,
      now: Date,
    ) => Promise<MutationReceipt>,
  ) {
    const canonical = Object.entries(input).sort(([left], [right]) =>
      left.localeCompare(right),
    );
    const intentHash = createHash('sha256')
      .update(JSON.stringify([identity.id, operation, canonical]))
      .digest('hex');

    return serializedTransaction(database, async (tx) => {
      await repository.lockMutation(tx, input.submissionId, identity.id);
      const actor = await requireCurrentStaff(identity, tx);
      if (actor.role === 'agent') throw forbidden();

      const prior = await repository.readMutationReceipt(
        tx,
        actor.id,
        input.submissionId,
      );
      if (prior) {
        if (prior.intentHash !== intentHash)
          throw conflict(
            'CONFLICT',
            'The submission was already used for a different change.',
          );
        return {
          dealId: prior.dealId,
          version: prior.version,
          ...(prior.entryId && { entryId: prior.entryId }),
          ...(prior.sourceId && { replacesDealId: prior.sourceId }),
          ...(prior.sourceVersion !== null && {
            sourceVersion: prior.sourceVersion,
          }),
        };
      }

      const receipt = await perform(tx, actor, clock());
      await repository.saveMutationReceipt(
        tx,
        actor.id,
        input.submissionId,
        intentHash,
        receipt,
      );
      return receipt;
    });
  }

  return {
    list(identity: Actor, query: ListQuery) {
      return serializedTransaction(database, async (tx) => {
        const actor = await requireCurrentStaff(identity, tx);
        const isAgent = actor.role === 'agent';
        if (isAgent && query.agentId) throw forbidden();

        const { items, total, totals } = await repository.list(
          tx,
          query,
          actor,
        );
        const toItem = isAgent ? agentDealItem : managerDealItem;
        return {
          items: items.map(({ deal, collectedFils, paidFils }) =>
            toItem(deal, dealBalancesFromTotals(deal, collectedFils, paidFils)),
          ),
          total,
          page: query.page,
          pageSize: query.pageSize,
          summary: summarizeDeals(totals, isAgent),
        };
      });
    },

    detail(identity: Actor, dealId: string) {
      return serializedTransaction(database, async (tx) => {
        const actor = await requireCurrentStaff(identity, tx);
        const deal = await getDeal(tx, dealId, actor);
        return actor.role === 'agent'
          ? agentDealDetail(deal)
          : managerDealDetail(deal);
      });
    },

    byLead(identity: Actor, leadId: string) {
      return serializedTransaction(database, async (tx) => {
        const actor = await requireCurrentStaff(identity, tx);
        if (actor.role === 'agent') throw forbidden();

        const lead = await getLead(tx, leadId);
        const current = lead.dealSlot?.currentDeal;
        return {
          deal: current
            ? {
                id: current.id,
                version: current.version,
                status: dealStatus(current.voidedAt),
              }
            : null,
        };
      });
    },

    create(identity: Actor, input: CreateInput) {
      return mutate(
        identity,
        ['create', input.leadId],
        input,
        async (tx, actor, now) => {
          const lead = await getLead(tx, input.leadId);
          if (lead.dealSlot)
            throw conflict(
              'DEAL_ALREADY_EXISTS',
              'This lead already has a deal.',
            );
          ensureWonLead(lead, input.expectedLeadVersion);

          const terms = await confirmTerms(tx, lead, input, now);
          const deal = await repository.create(tx, actor, lead, terms);
          await repository.createSlot(tx, lead.id, deal.id);
          await recordDealAudit(tx, {
            actor,
            dealId: deal.id,
            action: 'deal.created',
          });
          return { dealId: deal.id, version: deal.version };
        },
      );
    },

    updateTerms(identity: Actor, dealId: string, input: UpdateInput) {
      return mutate(
        identity,
        ['update_terms', dealId],
        input,
        async (tx, actor, now) => {
          const deal = await getDeal(tx, dealId, actor);
          ensureVersion(deal.version, input.expectedVersion);
          ensureActive(deal);
          if (deal.entries.length)
            throw conflict(
              'TERMS_LOCKED',
              'Terms are locked after the first financial entry.',
            );

          const lead = await getLead(tx, deal.leadId);
          const terms = await confirmTerms(tx, lead, input, now);
          const { version } = await repository.updateTerms(
            tx,
            dealId,
            lead.name,
            terms,
          );
          await recordDealAudit(tx, {
            actor,
            dealId,
            action: 'deal.terms_updated',
          });
          return { dealId, version };
        },
      );
    },

    recordEntry(
      identity: Actor,
      dealId: string,
      kind: EntryKind,
      input: EntryInput,
    ) {
      return mutate(identity, [kind, dealId], input, async (tx, actor, now) => {
        const deal = await getDeal(tx, dealId, actor);
        ensureVersion(deal.version, input.expectedVersion);
        ensureActive(deal);
        validateEntry(deal, kind, input, now);

        const entry = await repository.recordEntry(
          tx,
          dealId,
          kind,
          actor,
          input,
        );
        const { version } = await repository.incrementVersion(tx, dealId);
        await recordDealAudit(tx, {
          actor,
          dealId,
          entryId: entry.id,
          action:
            kind === 'receipt'
              ? 'deal.receipt_recorded'
              : 'deal.payout_recorded',
        });
        return { dealId, version, entryId: entry.id };
      });
    },

    voidEntry(
      identity: Actor,
      dealId: string,
      entryId: string,
      input: VoidInput,
    ) {
      return mutate(
        identity,
        ['void_entry', dealId, entryId],
        input,
        async (tx, actor, now) => {
          const deal = await getDeal(tx, dealId, actor);
          ensureVersion(deal.version, input.expectedVersion);
          ensureActive(deal);
          const entry = deal.entries.find(
            (candidate) => candidate.id === entryId,
          );
          if (!entry) throw notFound('Financial entry');
          if (entry.voidedAt)
            throw conflict('CONFLICT', 'The financial entry is already void.');
          if (
            entry.kind === 'receipt' &&
            dealBalances(deal).agent.paidFils !== 0n
          )
            throw conflict(
              'ENTRY_VOID_BLOCKED',
              'Void active erroneous payments before voiding a receipt.',
            );

          await repository.voidEntry(tx, entry.id, actor, input.reason, now);
          const { version } = await repository.incrementVersion(tx, dealId);
          await recordDealAudit(tx, {
            actor,
            dealId,
            entryId,
            action: 'deal.entry_voided',
          });
          return { dealId, version, entryId };
        },
      );
    },

    voidDeal(identity: Actor, dealId: string, input: VoidInput) {
      return mutate(
        identity,
        ['void_deal', dealId],
        input,
        async (tx, actor, now) => {
          const deal = await getDeal(tx, dealId, actor);
          ensureVersion(deal.version, input.expectedVersion);
          ensureActive(deal);
          ensureEmpty(deal);

          const { version } = await repository.voidDeal(
            tx,
            dealId,
            actor,
            input.reason,
            now,
          );
          await endDocumentAccess(tx, deal.leadId, actor.id, dealId);
          await recordDealAudit(tx, { actor, dealId, action: 'deal.voided' });
          return { dealId, version };
        },
      );
    },

    replaceDeal(identity: Actor, sourceId: string, input: ReplacementInput) {
      return mutate(
        identity,
        ['replace', sourceId],
        input,
        async (tx, actor, now) => {
          const source = await getDeal(tx, sourceId, actor);
          if (source.replacedByDeal)
            throw conflict(
              'DEAL_REPLACEMENT_EXISTS',
              'A replacement already exists for this deal.',
            );

          const lead = await getLead(tx, source.leadId);
          if (!source.voidedAt || lead.dealSlot?.currentDeal.id !== sourceId)
            throw conflict(
              'DEAL_REPLACEMENT_NOT_ALLOWED',
              'Only the latest void deal may be replaced.',
            );
          ensureVersion(source.version, input.expectedVersion);
          ensureWonLead(lead, input.expectedLeadVersion);
          ensureEmpty(source);

          const terms = await confirmTerms(tx, lead, input, now);
          const replacement = await repository.create(tx, actor, lead, terms, {
            dealId: sourceId,
            reason: input.reason,
          });
          await repository.advanceSlot(tx, lead.id, replacement.id);
          const sourceVersion = (
            await repository.incrementVersion(tx, sourceId)
          ).version;
          await recordDealAudit(tx, {
            actor,
            dealId: sourceId,
            replacementDealId: replacement.id,
            action: 'deal.replaced',
          });
          await recordDealAudit(tx, {
            actor,
            dealId: replacement.id,
            replacesDealId: sourceId,
            action: 'deal.created',
          });
          return {
            dealId: replacement.id,
            version: replacement.version,
            replacesDealId: sourceId,
            sourceVersion,
          };
        },
      );
    },
  };
}

export type DealService = ReturnType<typeof createDealService>;
