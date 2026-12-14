import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { smtpFixture } from './email-smtp-fixture.js';
import { createEmailConsumer } from '../src/modules/email/email.consumer.js';
import { createEmailSender } from '../src/modules/email/email.sender.js';
import { authFixture } from './auth-fixture.js';
import {
  documentEvent,
  retireDocumentEvents,
  type DocumentEvent,
} from '../src/modules/documents/events.js';
import { listEvents } from '../src/modules/audit-log/audit-log.repository.js';
import { auditLogDto } from '../src/modules/audit-log/audit-log.dto.js';
import { notificationRepository } from '../src/modules/notifications/notifications.repository.js';
import { readProducerConfig } from '../src/modules/email/email.config.js';
import { createEmailCrypto } from '../src/modules/email/email.crypto.js';
import { createEmailRepository } from '../src/modules/email/email.repository.js';
import { renderEmail } from '../src/modules/email/email.templates.js';

const fixture = await authFixture();
afterAll(() => fixture.close());
const db = fixture.database;
const config = readProducerConfig({
  DOCUMENTS_ENABLED: true,
  EMAIL_DOCUMENT_NOTIFICATIONS_ENABLED: true,
  EMAIL_PAYLOAD_KEYS: JSON.stringify({
    key: Buffer.alloc(32, 2).toString('base64'),
  }),
  EMAIL_PAYLOAD_ACTIVE_KEY_ID: 'key',
  APP_ORIGIN: 'https://example.test',
  SMTP_REPLY_TO: 'help@example.test',
})!;
const crypto = createEmailCrypto(config);
const queue = createEmailRepository(db, crypto, config);

const agent = {
  id: 'staff-agent',
  role: 'agent',
  name: 'Agent',
  sessionId: 'test',
} as const;
const manager = {
  id: 'staff-manager',
  role: 'manager',
  name: 'Manager',
  sessionId: 'test',
} as const;
for (const { id, name, role } of [agent, manager]) {
  await db.user.create({
    data: { id, name, role, email: id + '@example.test' },
  });
}
const client = await db.clientUser.create({
  data: {
    id: 'client-private-id',
    email: 'client@example.test',
    name: 'Client',
    emailVerified: true,
  },
});
async function setup() {
  const { id: leadId } = await db.lead.create({
    data: {
      assignedAgentId: agent.id,
      name: 'Visitor',
      source: 'website',
      purpose: 'sale',
      searchName: 'visitor',
      searchEmail: '',
      searchPhone: '',
      searchPropertyTitle: '',
    },
  });
  const { id: linkRevision } = await db.clientLeadInvitation.create({
    data: {
      leadId,
      issuerId: manager.id,
      leadVersion: 1,
      tokenDigest: randomUUID(),
      expiresAt: new Date(Date.now() + 5000),
      recipientEmail: client.email,
      status: 'accepted',
      acceptedAt: new Date(),
    },
  });
  await db.clientLeadLink.create({
    data: { leadId, clientId: client.id, acceptedInvitationId: linkRevision },
  });
  const { id: targetId } = await db.documentRequest.create({
    data: {
      leadId,
      linkRevision,
      type: 'passport',
      message: 'private message',
    },
  });
  const emit = (
    action: DocumentEvent['action'],
    extra: Partial<DocumentEvent> = {},
  ) =>
    db.$transaction((tx) =>
      documentEvent(
        tx,
        {
          leadId,
          targetId,
          linkRevision,
          actorRealm: 'staff',
          actorId: manager.id,
          action,
          ...extra,
        },
        [],
        config,
      ),
    );
  const mail = () => db.emailNotification.findMany({ where: { leadId } });
  return { leadId, targetId, linkRevision, emit, mail };
}

it('excludes library rows before paging, masks client identities and retires transferred inbox items', async () => {
  const { leadId, emit } = await setup();
  const personal = randomUUID();
  const actor = { actorRealm: 'client', actorId: client.id } as const;
  await documentEvent(db, { ...actor, targetId: personal, action: 'created' });
  await emit('submitted', actor);
  const log = auditLogDto(
    await listEvents(db, {
      from: new Date(0),
      to: new Date(Date.now() + 10000),
      actorKind: 'client',
      page: 1,
      pageSize: 1,
    }),
  );
  expect(log.total).toBe(1);
  expect(log.items[0]).toMatchObject({
    entity: { type: 'document', id: leadId, available: true },
    actor: { kind: 'client', id: null },
  });
  expect(JSON.stringify(log)).not.toContain(personal);
  expect(
    (await notificationRepository.list(agent, null, 20, db)).rows,
  ).toContainEqual(
    expect.objectContaining({ leadId, type: 'document_submitted' }),
  );

  await db.lead.update({
    where: { id: leadId },
    data: { assignedAgentId: null },
  });
  await emit('reassigned');
  await emit('resubmitted', actor);
  expect(
    (await notificationRepository.list(manager, null, 20, db)).rows,
  ).toContainEqual(
    expect.objectContaining({ leadId, type: 'document_replaced' }),
  );
  expect(
    await db.notification.count({
      where: { leadId, recipientId: agent.id, retiredAt: null },
    }),
  ).toBe(0);
});

it('queues one encrypted request batch and suppresses changes in the linked account', async () => {
  const { leadId, linkRevision, targetId, emit, mail } = await setup();
  const second = await db.documentRequest.create({
    data: { leadId, linkRevision, type: 'emirates_id' },
  });
  await emit('requested', { requestIds: [targetId, second.id] });
  const rows = await mail();
  expect(rows).toHaveLength(1);
  expect(
    await db.recordAuditEvent.count({
      where: { entityId: leadId, action: 'document.requested' },
    }),
  ).toBe(2);
  const row = rows[0]!;
  expect(JSON.stringify(row)).not.toContain(client.email);
  const message = renderEmail(row.kind, 1, crypto.open(row));
  expect(message.text).toContain('https://example.test/portal/documents');
  for (const secret of [
    'private message',
    'passport',
    targetId,
    linkRevision,
    leadId,
    client.id,
  ])
    expect(JSON.stringify(message)).not.toContain(secret);

  await db.clientLeadLink.delete({ where: { leadId } });
  expect(await queue.claimSend(row.id, Date.now(), 'claim')).toBeNull();
  expect((await mail())[0]?.status).toBe('SUPPRESSED');
});

it('rejects superseded reviews, delivers a current completion and keeps audit and inbox writes atomic', async () => {
  const { leadId, targetId, emit, mail } = await setup();
  await db.documentRequest.update({
    where: { id: targetId },
    data: {
      status: 'rejected',
      revision: 2,
      rejectionReason: 'sensitive rejection',
    },
  });
  await emit('rejected');
  const rejected = (await mail())[0]!;
  expect(JSON.stringify(crypto.open(rejected))).not.toContain(
    'sensitive rejection',
  );
  await db.documentRequest.update({
    where: { id: targetId },
    data: { status: 'verified', revision: 4 },
  });
  expect(await queue.claimSend(rejected.id, Date.now(), 'old')).toBeNull();

  await expect(
    db.$transaction(async (tx) => {
      await documentEvent(tx, {
        leadId,
        targetId,
        actorId: manager.id,
        actorRealm: 'staff',
        action: 'completed',
      });
      throw new Error('rollback');
    }),
  ).rejects.toThrow('rollback');
  expect(await db.notification.count({ where: { leadId } })).toBe(0);
  await emit('completed', { targetId: leadId });
  const completion = (await mail()).find((row) => row.id !== rejected.id)!;
  expect(
    await queue.claimSend(completion.id, Date.now(), 'current'),
  ).toMatchObject({ payload: { action: 'completed', to: client.email } });
  expect(
    await db.notification.count({
      where: { leadId, type: 'documents_completed' },
    }),
  ).toBe(1);
});

it('prevents mail and inbox resurrection after a link ends and keeps document mail opt-in', async () => {
  expect(readProducerConfig({ DOCUMENTS_ENABLED: true })).toBeNull();
  expect(
    readProducerConfig({
      EMAIL_DOCUMENT_NOTIFICATIONS_ENABLED: true,
      DOCUMENTS_ENABLED: false,
    }),
  ).toBeNull();

  const { leadId, emit, mail } = await setup();
  await emit('reminded');
  await emit('submitted');
  const [reminder] = await mail();
  expect(
    await db.$transaction((tx) => retireDocumentEvents(tx, leadId)),
  ).toEqual([agent.id]);
  expect(await queue.claimSend(reminder!.id, Date.now(), 'closed')).toBeNull();
  expect((await mail())[0]?.status).toBe('SUPPRESSED');
  expect(
    await db.notification.count({ where: { leadId, retiredAt: null } }),
  ).toBe(0);
});

it('rechecks outbound shares, ownership changes and worker activation before delivery', async () => {
  const { leadId, linkRevision, emit, mail } = await setup();
  const version = await db.documentVersion.create({
    data: {
      document: { create: { leadId, type: 'contract' } },
      revision: 1,
      uploaderRole: 'manager',
      uploaderId: manager.id,
    },
  });
  const share = await db.documentAccessGrant.create({
    data: { versionId: version.id, leadId, linkRevision, actorId: manager.id },
  });
  await emit('shared', { targetId: share.id });
  const [shared] = await mail();
  await db.documentAccessGrant.update({
    where: { id: share.id },
    data: { revokedAt: new Date() },
  });
  expect(await queue.claimSend(shared!.id, Date.now(), 'withdrawn')).toBeNull();

  await emit('reassigned', { targetId: leadId });
  const assigned = (await mail()).find((row) => row.status === 'PENDING')!;
  await db.lead.update({
    where: { id: leadId },
    data: { assignedAgentId: null },
  });
  expect(await queue.claimSend(assigned.id, Date.now(), 'changed')).toBeNull();
  await emit('reminded');
  const reminder = (await mail()).find((row) => row.status === 'PENDING')!;
  const disabled = createEmailRepository(db, crypto, {
    ...config,
    documentsEnabled: false,
  });
  expect(
    await disabled.claimSend(reminder.id, Date.now(), 'disabled'),
  ).toBeNull();
  expect(
    (await mail()).find((row) => row.id === reminder.id)?.lastErrorCode,
  ).toBe('EMAIL_GROUP_DISABLED');
});

it('delivers a redacted portal notice once through the worker consumer and loopback SMTP', async () => {
  const { leadId, linkRevision, targetId, emit, mail } = await setup();
  await emit('requested');
  const [intent] = await mail();
  const smtp = await smtpFixture();
  const sender = createEmailSender({
    host: '127.0.0.1',
    port: smtp.port,
    secure: false,
    requireTLS: false,
    from: 'agency@example.test',
    replyTo: config.replyTo,
  });
  try {
    const consume = createEmailConsumer({ repository: queue, sender });
    await consume(intent!.id);
    await consume(intent!.id);
    expect((await mail())[0]?.status).toBe('SUBMITTED');
    expect(smtp.messages).toHaveLength(1);
    const message = smtp.messages[0]!.replaceAll('=\r\n', '');
    expect(message).toContain('To: client@example.test');
    expect(message).toContain('https://example.test/portal/documents');
    for (const secret of [
      leadId,
      linkRevision,
      targetId,
      'passport',
      'private message',
      'Content-Disposition: attachment',
    ])
      expect(message).not.toContain(secret);
  } finally {
    sender.close();
    await smtp.close();
  }
});
