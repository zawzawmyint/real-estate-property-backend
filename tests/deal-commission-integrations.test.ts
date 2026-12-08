import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { recordDealAudit } from '../src/modules/audit-log/audit-log.events.js';
import { leadFixture } from './lead-fixture.js';

let f: Awaited<ReturnType<typeof leadFixture>>;

beforeAll(async () => {
  f = await leadFixture();
});

afterAll(async () => {
  await f?.close();
});

function write(
  method: 'post' | 'patch' | 'delete',
  path: string,
  role = 'manager',
) {
  const client = request(f.app);
  return client[method]('/api/v1/staff/' + path)
    .set('Cookie', f.cookies[role]!)
    .set('Origin', f.env.APP_ORIGIN);
}

async function dealFixture() {
  const lead = await f.create();
  await f.database.lead.update({
    where: { id: lead.id },
    data: { stage: 'won' },
  });
  const property = await f.database.property.create({
    data: { title: 'Marina deal property', purpose: 'sale' },
  });
  const terms = {
    leadId: lead.id,
    expectedLeadVersion: lead.version,
    propertyId: property.id,
    agentId: f.ids.agent!,
    purpose: 'sale',
    dealValueFils: 100_000_000,
    closedOn: '2025-12-01',
    commissionFils: 2_000_000,
    agentShareBps: 5_000,
  };
  return { lead, property, terms };
}

it('preserves active and void deals when deleting an archived property and links retained deal audit events', async () => {
  const { lead, property, terms } = await dealFixture();
  const deal = await f.database.deal.create({
    data: {
      leadId: lead.id,
      leadLabel: 'Deal lead',
      propertyId: property.id,
      propertyTitle: property.title,
      agentId: f.ids.other!,
      agentName: 'Agent',
      purpose: terms.purpose,
      dealValueFils: terms.dealValueFils,
      closedOn: terms.closedOn,
      commissionFils: terms.commissionFils,
      agentShareBps: terms.agentShareBps,
      agentEntitlementFils: 1_000_000,
      createdById: f.ids.manager!,
    },
  });
  const archive = await write('patch', 'properties/' + property.id).send({
    publishingState: 'archived',
  });
  expect(archive.status, JSON.stringify(archive.body)).toBe(200);

  async function expectDeleteConflict() {
    const deletion = await write(
      'delete',
      'properties/' + property.id,
      'admin',
    );
    expect(deletion.status).toBe(409);
    expect(deletion.body.error).toMatchObject({
      code: 'DEAL_REFERENCE_EXISTS',
    });
    expect(
      await f.database.property.findUnique({ where: { id: property.id } }),
    ).toMatchObject({ publishingState: 'archived' });
    expect(
      await f.database.recordAuditEvent.count({
        where: { entityId: property.id, action: 'property.deleted' },
      }),
    ).toBe(0);
  }

  await expectDeleteConflict();
  await expect(
    f.database.lead.delete({ where: { id: lead.id } }),
  ).rejects.toMatchObject({ code: 'P2003' });
  await expect(
    f.database.user.delete({ where: { id: f.ids.other! } }),
  ).rejects.toMatchObject({ code: 'P2003' });
  await f.operator.deactivate('other@lead-fixture.test');
  expect(
    await f.database.deal.findUnique({ where: { id: deal.id } }),
  ).toMatchObject({
    agentId: f.ids.other,
  });

  await f.database.$transaction(async (tx) => {
    const actor = {
      id: f.ids.manager!,
      name: 'Manager',
      role: 'manager',
    } as const;
    await tx.deal.update({
      where: { id: deal.id },
      data: {
        voidedAt: new Date(),
        voidedById: actor.id,
        voidReason: 'Private reason',
      },
    });
    await recordDealAudit(tx, {
      actor,
      dealId: deal.id,
      action: 'deal.voided',
    });
  });
  await expectDeleteConflict();

  const query = new URLSearchParams({
    from: new Date(Date.now() - 3_600_000).toISOString(),
    to: new Date(Date.now() + 3_600_000).toISOString(),
    entityType: 'deal',
    entityId: deal.id,
    action: 'deal.voided',
  });
  const activity = await request(f.app)
    .get('/api/v1/staff/audit-log?' + query.toString())
    .set('Cookie', f.cookies.manager!);
  expect(activity.status).toBe(200);
  expect(activity.body.items).toEqual([
    expect.objectContaining({
      action: 'deal.voided',
      entity: {
        type: 'deal',
        id: deal.id,
        label: 'Deal ' + deal.id,
        available: true,
      },
      changes: [],
    }),
  ]);
});

it('rolls back the replacement, slot, source version and submission receipt if its audit write fails', async () => {
  const { lead, terms } = await dealFixture();
  const created = await write('post', 'deals').send({
    ...terms,
    submissionId: randomUUID(),
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const dealId = created.body.dealId as string;
  const voided = await write('post', 'deals/' + dealId + '/void').send({
    submissionId: randomUUID(),
    expectedVersion: created.body.version,
    reason: 'Incorrect original deal terms',
  });
  expect(voided.status, JSON.stringify(voided.body)).toBe(200);
  const sourceVersion = voided.body.version as number;

  const { leadId, ...replacementTerms } = terms;
  const replacement = {
    ...replacementTerms,
    expectedVersion: sourceVersion,
    submissionId: randomUUID(),
    reason: 'Private correction reason',
  };
  const replacePath = 'deals/' + dealId + '/replacement';
  const auditCount = await f.database.recordAuditEvent.count();
  await f.database.$executeRaw`
    CREATE TRIGGER reject_replacement_audit
    BEFORE INSERT ON RecordAuditEvent
    WHEN NEW.action = 'deal.replaced'
    BEGIN
      SELECT RAISE(ABORT, 'forced audit insertion failure');
    END
  `;
  try {
    const failed = await write('post', replacePath).send(replacement);
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).not.toContain(
      'forced audit insertion failure',
    );
    expect(await f.database.deal.findMany({ where: { leadId } })).toEqual([
      expect.objectContaining({ id: dealId, version: sourceVersion }),
    ]);
    expect(
      await f.database.dealSlot.findUnique({ where: { leadId } }),
    ).toMatchObject({
      currentDealId: dealId,
    });
    expect(await f.database.recordAuditEvent.count()).toBe(auditCount);
    expect(
      await f.database.dealMutationReceipt.count({
        where: { submissionId: replacement.submissionId },
      }),
    ).toBe(0);
  } finally {
    await f.database.$executeRaw`DROP TRIGGER reject_replacement_audit`;
  }

  const retried = await write('post', replacePath).send(replacement);
  expect(retried.status, JSON.stringify(retried.body)).toBe(201);
  expect(
    await f.database.dealSlot.findUnique({ where: { leadId: lead.id } }),
  ).toMatchObject({
    currentDealId: retried.body.dealId,
  });
  const sourceAudit = await f.database.recordAuditEvent.findFirstOrThrow({
    where: { entityId: dealId, action: 'deal.replaced' },
  });
  expect(JSON.parse(sourceAudit.changesJson)).toEqual([
    {
      field: 'replacementDealId',
      redacted: false,
      before: null,
      after: retried.body.dealId,
    },
  ]);
});
