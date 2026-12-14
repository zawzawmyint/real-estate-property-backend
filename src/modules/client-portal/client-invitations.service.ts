import { endDocumentAccess } from '../documents/lifecycle.js';
import { createHash, randomBytes } from 'node:crypto';
import {
  serializedTransaction,
  type Database,
  type Transaction,
} from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import { isStaffRole, normalizeEmail } from '../auth/auth.js';
import { requireCurrentStaff } from '../auth/staff-actor.js';
import type { Actor } from '../leads/leads.repository.js';
import type { ClientPortalRuntime } from '../client-auth/client-auth.runtime.js';
import { portalRepository as repo } from './client-portal.repository.js';

type Lead = NonNullable<Awaited<ReturnType<typeof repo.lead>>>;
type Invitation = NonNullable<Awaited<ReturnType<typeof repo.candidate>>>;
const lifetime = 7 * 24 * 60 * 60 * 1000;
const digest = (raw: string) => createHash('sha256').update(raw).digest('hex');
const invalid = () =>
  new AppError(409, 'INVITATION_INVALID', 'This invitation is no longer valid');
const changed = () =>
  new AppError(
    409,
    'LEAD_CHANGED',
    'Refresh the lead before sending a new invitation',
  );

function canAccessLead(role: string, userId: string, lead: Lead) {
  return (
    isStaffRole(role) && (role !== 'agent' || lead.assignedAgentId === userId)
  );
}

function validContext(invite: Invitation, lead: Lead, now: Date) {
  return (
    invite.expiresAt > now &&
    !lead.clientLink &&
    lead.version === invite.leadVersion &&
    !!lead.email &&
    normalizeEmail(lead.email) === invite.recipientEmail &&
    !invite.issuer.disabled &&
    !invite.issuer.banned &&
    canAccessLead(invite.issuer.role, invite.issuer.id, lead)
  );
}

async function staffLead(
  tx: Transaction,
  identity: Actor,
  leadId: string,
  unlink = false,
) {
  const actor = await requireCurrentStaff(identity, tx);
  if (unlink && actor.role === 'agent')
    throw new AppError(
      403,
      'FORBIDDEN',
      'Manager or administrator access required',
    );
  const lead = await repo.lead(tx, leadId);
  if (!lead || !canAccessLead(actor.role, actor.id, lead))
    throw new AppError(404, 'NOT_FOUND', 'Lead not found');
  return lead;
}

export function createInvitationService(
  database: Database,
  runtime: Pick<ClientPortalRuntime, 'sendInvitation'>,
) {
  return {
    status(identity: Actor, leadId: string) {
      return serializedTransaction(database, async (tx) => {
        const lead = await staffLead(tx, identity, leadId);
        const invite = await repo.pending(tx, leadId);
        return {
          linked: !!lead.clientLink,
          pendingInvitation: invite
            ? {
                id: invite.id,
                expiresAt: invite.expiresAt.toISOString(),
                valid: validContext(invite, lead, new Date()),
              }
            : null,
        };
      });
    },

    async issue(identity: Actor, leadId: string, expectedVersion: number) {
      const token = randomBytes(32).toString('base64url');
      const hash = digest(token);
      const expiresAt = new Date(Date.now() + lifetime);
      const { id, recipientEmail } = await serializedTransaction(
        database,
        async (tx) => {
          await repo.lockLead(tx, leadId);
          const lead = await staffLead(tx, identity, leadId);
          if (lead.version !== expectedVersion) throw changed();
          if (lead.clientLink)
            throw new AppError(
              409,
              'CLIENT_ALREADY_LINKED',
              'This lead already has a linked client',
            );
          const recipientEmail = normalizeEmail(lead.email ?? '');
          if (!recipientEmail)
            throw new AppError(
              422,
              'LEAD_EMAIL_REQUIRED',
              'Add an email address to this lead first',
            );
          const candidate = await repo.stage(
            tx,
            leadId,
            identity.id,
            expectedVersion,
            recipientEmail,
            hash,
            expiresAt,
          );
          return { id: candidate.id, recipientEmail };
        },
      );

      // SMTP may have accepted the message even when its acknowledgement is lost.
      // Only a successful submission followed by a current authorization check activates it.
      try {
        try {
          await runtime.sendInvitation(
            recipientEmail,
            token,
            expiresAt,
            identity.id,
          );
        } catch (error) {
          if (error instanceof AppError && error.status === 429) throw error;
          throw new AppError(
            503,
            'INVITATION_SEND_FAILED',
            'Unable to confirm invitation delivery. Please send a fresh invitation.',
          );
        }
        await serializedTransaction(database, async (tx) => {
          await repo.lockLead(tx, leadId);
          const lead = await staffLead(tx, identity, leadId);
          const candidate = await repo.candidate(tx, hash);
          const now = new Date();
          if (
            !candidate ||
            candidate.status !== 'staged' ||
            !validContext(candidate, lead, now)
          )
            throw changed();
          await repo.activate(tx, leadId, id, now);
        });
      } catch (error) {
        await serializedTransaction(database, (tx) => repo.discard(tx, id));
        throw error;
      }
      return {
        invitationId: id,
        expiresAt: expiresAt.toISOString(),
        delivery: 'submitted',
      };
    },

    accept(clientId: string, token: string) {
      const hash = digest(token);
      return serializedTransaction(database, async (tx) => {
        await repo.lockInvitation(tx, hash);
        const invite = await repo.candidate(tx, hash);
        const client = await repo.client(tx, clientId);
        if (
          !invite ||
          !client?.emailVerified ||
          invite.recipientEmail !== normalizeEmail(client.email)
        )
          throw invalid();
        if (invite.status === 'accepted' && invite.link?.clientId === clientId)
          return { linked: true };
        const lead = await repo.lead(tx, invite.leadId);
        const now = new Date();
        if (
          invite.status !== 'pending' ||
          !lead ||
          !validContext(invite, lead, now)
        )
          throw invalid();
        await repo.accept(tx, lead.id, clientId, invite.id, now);
        return { linked: true };
      });
    },

    revoke(identity: Actor, leadId: string, invitationId: string) {
      return serializedTransaction(database, async (tx) => {
        await repo.lockLead(tx, leadId);
        await staffLead(tx, identity, leadId);
        await repo.revoke(tx, leadId, invitationId);
      });
    },

    unlink(identity: Actor, leadId: string) {
      return serializedTransaction(database, async (tx) => {
        await repo.lockLead(tx, leadId);
        await staffLead(tx, identity, leadId, true);
        await repo.revoke(tx, leadId);
        await endDocumentAccess(tx, leadId, identity.id);
        await repo.unlink(tx, leadId);
      });
    },
  };
}
