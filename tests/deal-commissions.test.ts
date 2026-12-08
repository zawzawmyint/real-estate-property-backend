import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/infrastructure/database/client.js';
import { createStaffAuth } from '../src/modules/auth/auth.js';
import { leadFixture } from './lead-fixture.js';

const base = '/api/v1/staff/deals';
const occurredOn = '2026-01-02';
let f: Awaited<ReturnType<typeof leadFixture>>;
let propertyId: string;

beforeAll(async () => {
  f = await leadFixture();
  const property = await f.database.property.create({
    data: { title: 'Closing property', purpose: 'sale', priceFils: 270000000n },
  });
  propertyId = property.id;
});

afterAll(async () => {
  await f?.close();
});

function write(path = '', role = 'manager', app = f.app) {
  return request(app)
    .post(base + path)
    .set('Cookie', f.cookies[role]!)
    .set('Origin', f.env.APP_ORIGIN);
}

function read(path = '', role = 'manager') {
  return request(f.app)
    .get(base + path)
    .set('Cookie', f.cookies[role]!);
}

async function input(stage = 'won') {
  const lead = await f.create();
  if (stage === 'won')
    await f.database.lead.update({ where: { id: lead.id }, data: { stage } });
  return {
    submissionId: randomUUID(),
    expectedLeadVersion: 1,
    leadId: lead.id,
    propertyId,
    agentId: f.ids.agent!,
    purpose: 'sale',
    closedOn: '2026-01-01',
    dealValueFils: 300000000,
    commissionFils: 2000000,
    agentShareBps: 5000,
  };
}

const mutation = (expectedVersion: number) => ({
  expectedVersion,
  submissionId: randomUUID(),
});

async function created(terms?: Awaited<ReturnType<typeof input>>) {
  const result = await write().send(terms ?? (await input()));
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  return result.body.dealId as string;
}

it('resolves uppercase UUIDs and replays the same submission while preserving staff ID case', async () => {
  const terms = await input();
  const agentId = 'CommissionAgent-MixedCase';
  await f.database.user.create({
    data: {
      id: agentId,
      name: 'Case test',
      email: 'case@deal.test',
      role: 'agent',
    },
  });
  const body = { ...terms, agentId };
  const receipt = await write().send(body).expect(201);
  const replay = {
    ...body,
    submissionId: body.submissionId.toUpperCase(),
    leadId: body.leadId.toUpperCase(),
    propertyId: body.propertyId.toUpperCase(),
  };
  await write().send(replay).expect(201, receipt.body);
  const upperPath = `/${receipt.body.dealId.toUpperCase()}`;
  const entry = { ...mutation(1), amountFils: 125, occurredOn };
  const recorded = await write(`/${receipt.body.dealId}/receipts`)
    .send(entry)
    .expect(201);
  await write(`${upperPath}/receipts`)
    .send({ ...entry, submissionId: entry.submissionId.toUpperCase() })
    .expect(201, recorded.body);

  const detail = await read(upperPath).expect(200);
  expect(detail.body.version).toBe(2);
  expect(detail.body.collectedFils).toBe(125);
  expect(detail.body.entries.map(({ id }: { id: string }) => id)).toEqual([
    recorded.body.entryId,
  ]);
  await write(
    `${upperPath}/entries/${recorded.body.entryId.toUpperCase()}/void`,
  )
    .send({ ...mutation(2), reason: 'Correct test receipt' })
    .expect(200);
  expect(detail.body.agent.id).toBe(agentId);
  const filtered = await read(`?agentId=${agentId.toLowerCase()}`).expect(200);
  expect(filtered.body.total).toBe(0);
});

it('requires explicit Won-lead creation, rounds entitlement, snapshots terms and rejects duplicates', async () => {
  const terms = await input('new');
  await read(`/by-lead/${terms.leadId}`).expect(200, { deal: null });
  expect((await write().send(terms)).body.error.code).toBe('LEAD_NOT_WON');
  await f.database.lead.update({
    where: { id: terms.leadId },
    data: { stage: 'won' },
  });
  await read(`/by-lead/${terms.leadId}`).expect(200, { deal: null });
  await write()
    .send({ ...terms, commissionFils: 1, agentShareBps: 4999 })
    .expect(400);
  const id = await created({ ...terms, commissionFils: 3 });
  expect((await read(`/${id}`)).body).toMatchObject({
    dealValueFils: 300000000,
    commissionFils: 3,
    agentEntitlementFils: 2,
    agencyRetainedFils: 1,
    currentLeadStage: 'won',
  });
  const duplicate = await write().send({
    ...terms,
    submissionId: randomUUID(),
  });
  expect(duplicate.body.error.code).toBe('DEAL_ALREADY_EXISTS');
  await f.database.lead.update({
    where: { id: terms.leadId },
    data: { stage: 'contacted', assignedAgentId: f.ids.other! },
  });
  expect((await read(`/${id}`)).body.currentLeadStage).toBe('contacted');
  await write(`/${id}/receipts`)
    .send({
      ...mutation(1),
      amountFils: 3,
      occurredOn,
    })
    .expect(201);
});

it('serializes receipt and payout races, preserves replay, and redacts private terms', async () => {
  const id = await created();
  const partial = {
    ...mutation(1),
    amountFils: 1000000,
    occurredOn,
    note: 'Private note',
  };
  const receiptPath = `/${id}/receipts`;
  const payoutPath = `/${id}/payouts`;
  const first = await write(receiptPath).send(partial).expect(201);
  const blocked = await write(payoutPath).send({ ...partial, ...mutation(2) });
  expect(blocked.body.error.code).toBe('COMMISSION_NOT_COLLECTED');

  const second = await createDatabase(f.env.DATABASE_URL);
  const otherApp = createApp(f.env, createStaffAuth(f.env, second), second);
  try {
    const receipts = await Promise.all([
      write(receiptPath).send({ ...partial, ...mutation(2) }),
      write(receiptPath, 'manager', otherApp).send({
        ...partial,
        ...mutation(2),
      }),
    ]);
    expect(receipts.map((result) => result.status).sort()).toEqual([201, 409]);
    await write(receiptPath).send(partial).expect(201, first.body);
    expect(
      (await write(receiptPath).send({ ...partial, amountFils: 2 })).body.error
        .code,
    ).toBe('CONFLICT');

    const payouts = await Promise.all([
      write(payoutPath).send({
        ...partial,
        ...mutation(3),
        amountFils: 750000,
      }),
      write(payoutPath, 'manager', otherApp).send({
        ...partial,
        ...mutation(3),
        amountFils: 750000,
      }),
    ]);
    expect(payouts.map((result) => result.status).sort()).toEqual([201, 409]);
  } finally {
    await second.$disconnect();
  }

  const agent = await read(`/${id}`, 'agent').expect(200);
  expect(agent.headers['cache-control']).toBe('no-store');
  expect(agent.body).toMatchObject({
    agentEntitlementFils: 1000000,
    paidFils: 750000,
    eligiblePayoutFils: 250000,
    collectionStatus: 'fully_received',
    paymentStatus: 'partially_paid',
  });
  expect(Object.keys(agent.body.payouts[0]).sort()).toEqual([
    'amountFils',
    'id',
    'occurredOn',
    'voidedAt',
  ]);
  for (const key of [
    'commissionFils',
    'agentShareBps',
    'collectedFils',
    'entries',
    'leadId',
    'currentLeadStage',
    'replacesDealId',
  ])
    expect(agent.body).not.toHaveProperty(key);
  await read(`/${id}`, 'other').expect(404);
  await write(payoutPath, 'agent')
    .send({ ...partial, ...mutation(4) })
    .expect(403);
  await read(`?agentId=${f.ids.other}`, 'agent').expect(403);
  await request(f.app).get(`${base}/${id}`).expect(401);

  const refused = await write(`/${id}/entries/${first.body.entryId}/void`)
    .send({
      ...mutation(4),
      reason: 'Wrong bookkeeping entry',
    })
    .expect(409);
  expect(refused.body.error.code).toBe('ENTRY_VOID_BLOCKED');
  const list = await read(
    '?paymentStatus=partially_paid&page=2&pageSize=1',
  ).expect(200);
  expect(list.body).toMatchObject({
    items: [],
    total: 1,
    summary: { commissionFils: '2000000', paidFils: '750000' },
  });
});

it('keeps corrected entries and creates one replayable, redacted replacement with zero balances', async () => {
  const terms = await input();
  const id = await created(terms);
  const receipt = await write(`/${id}/receipts`)
    .send({
      ...mutation(1),
      amountFils: 2,
      occurredOn,
    })
    .expect(201);
  await write(`/${id}/entries/${receipt.body.entryId}/void`)
    .send({
      ...mutation(2),
      reason: 'Incorrect receipt',
    })
    .expect(200);
  const { leadId, expectedLeadVersion } = terms;
  const confirmedTerms = {
    propertyId: terms.propertyId,
    agentId: terms.agentId,
    purpose: terms.purpose,
    closedOn: terms.closedOn,
    dealValueFils: terms.dealValueFils,
    commissionFils: terms.commissionFils,
    agentShareBps: terms.agentShareBps,
  };
  const editing = await request(f.app)
    .patch(`${base}/${id}`)
    .set('Cookie', f.cookies.manager!)
    .set('Origin', f.env.APP_ORIGIN)
    .send({ ...confirmedTerms, ...mutation(3) });
  expect(editing.body.error.code).toBe('TERMS_LOCKED');
  await write(`/${id}/void`)
    .send({ ...mutation(3), reason: 'Incorrect initial terms' })
    .expect(200);
  await read(`/by-lead/${leadId}`).expect(200, {
    deal: { id, status: 'void', version: 4 },
  });
  await read(`/by-lead/${leadId}`, 'agent').expect(403);
  expect((await read('?status=void')).body.summary).toEqual({
    commissionFils: '0',
    collectedFils: '0',
    collectionOutstandingFils: '0',
    agencyRetainedFils: '0',
    agentEntitlementFils: '0',
    paidFils: '0',
    agentOutstandingFils: '0',
    eligiblePayoutFils: '0',
  });

  const body = {
    ...confirmedTerms,
    ...mutation(4),
    expectedLeadVersion,
    reason: 'Confirmed replacement terms',
    agentId: f.ids.other,
  };
  const path = `/${id}/replacement`;
  const competing = { ...body, submissionId: randomUUID() };
  const outcomes = await Promise.all([
    write(path).send(body),
    write(path).send(competing),
  ]);
  expect(outcomes.map((result) => result.status).sort()).toEqual([201, 409]);
  expect(
    outcomes.find((result) => result.status === 409)?.body.error.code,
  ).toBe('DEAL_REPLACEMENT_EXISTS');
  const winner = outcomes.findIndex((result) => result.status === 201);
  await write(path)
    .send(winner === 0 ? body : competing)
    .expect(201, outcomes[winner]!.body);
  const replacedByDealId = outcomes[winner]!.body.dealId;
  expect((await read(`/${id}`)).body).toMatchObject({
    replacedByDealId,
    version: 5,
    status: 'void',
    entries: [{ voidReason: 'Incorrect receipt' }],
  });
  await read(`/by-lead/${leadId}`).expect(200, {
    deal: { id: replacedByDealId, status: 'active', version: 1 },
  });
  const replacement = await read(`/${replacedByDealId}`);
  expect(replacement.body).toMatchObject({
    replacesDealId: id,
    collectedFils: 0,
    paidFils: 0,
    eligiblePayoutFils: 0,
    entries: [],
    paymentStatus: 'awaiting_collection',
  });
  await read(`/${replacedByDealId}`, 'agent').expect(404);
  await read(`/${id}`, 'other').expect(404);
  const ownVoid = await read(`/${id}`, 'agent').expect(200);
  expect(ownVoid.body).not.toHaveProperty('replacedByDealId');
  const ownReplacement = await read(`/${replacedByDealId}`, 'other').expect(
    200,
  );
  expect(ownReplacement.body).not.toHaveProperty('replacementReason');
});

it('enforces transport, calendar rules, financial limits, and scoped entry IDs', async () => {
  const terms = await input();
  await write()
    .send({ ...terms, unexpected: 1 })
    .expect(400);
  await write()
    .send({ ...terms, expectedLeadVersion: 2 })
    .expect(409);
  await write()
    .send({ ...terms, closedOn: '2026-02-29' })
    .expect(400);
  await write()
    .send({ ...terms, closedOn: '0000-01-01' })
    .expect(400);
  await write()
    .send({ ...terms, closedOn: '9999-12-31' })
    .expect(400);
  await write()
    .send({ ...terms, purpose: 'rent' })
    .expect(400);
  await write()
    .send({ ...terms, agentId: f.ids.admin })
    .expect(400);
  await request(f.app)
    .post(base)
    .set('Cookie', f.cookies.manager!)
    .send(terms)
    .expect(403);
  await write().type('text/plain').send('plain text').expect(415);
  await read('?page=2&page=3').expect(400);
  await read('?closedFrom=2026-01-02&closedTo=2026-01-01').expect(400);

  const id = await created(terms);
  const secondDeal = await created();
  const receiptPath = `/${id}/receipts`;
  const payoutPath = `/${id}/payouts`;
  const body = { ...mutation(1), occurredOn, amountFils: 2000000 };
  await write(receiptPath)
    .send({ ...body, occurredOn: '2025-12-31' })
    .expect(400);
  await write(receiptPath)
    .send({ ...body, occurredOn: '2026-04-31' })
    .expect(400);
  await write(receiptPath)
    .send({ ...body, occurredOn: '9999-12-31' })
    .expect(400);
  expect(
    (await write(receiptPath).send({ ...body, amountFils: 2000001 })).body.error
      .code,
  ).toBe('AMOUNT_EXCEEDS_BALANCE');
  const receipt = await write(receiptPath).send(body).expect(201);
  expect((await write(payoutPath).send(body)).body.error.code).toBe('CONFLICT');
  expect(
    (await write(`/${secondDeal}/receipts`).send(body)).body.error.code,
  ).toBe('CONFLICT');
  await write(`/${secondDeal}/entries/${receipt.body.entryId}/void`)
    .send({
      ...mutation(1),
      reason: 'Wrong deal entry',
    })
    .expect(404);

  const pay = { ...mutation(2), occurredOn, amountFils: 1000000 };
  await write(payoutPath)
    .send({ ...pay, occurredOn: '2026-01-01' })
    .expect(400);
  expect(
    (await write(payoutPath).send({ ...pay, amountFils: 1000001 })).body.error
      .code,
  ).toBe('AMOUNT_EXCEEDS_BALANCE');
  const payout = await write(payoutPath).send(pay).expect(201);
  expect((await read(`/${id}`)).body.paymentStatus).toBe('fully_paid');
  expect(
    (await write(`/${id}/void`).send({ ...mutation(3), reason: 'Still paid' }))
      .body.error.code,
  ).toBe('DEAL_NOT_EMPTY');
  await write(`/${id}/entries/${payout.body.entryId}/void`)
    .send({
      ...mutation(3),
      reason: 'Wrong payment',
    })
    .expect(200);
  await write(`/${id}/entries/${receipt.body.entryId}/void`)
    .send({
      ...mutation(4),
      reason: 'Wrong receipt',
    })
    .expect(200);
  expect((await read(`/${id}`)).body).toMatchObject({
    collectedFils: 0,
    paidFils: 0,
    eligiblePayoutFils: 0,
    paymentStatus: 'awaiting_collection',
  });
});

it('checks live roles and session revocation even for replayed mutations', async () => {
  const terms = await input();
  const independent = await input();
  const manager = await write()
    .send({
      ...independent,
      submissionId: terms.submissionId,
    })
    .expect(201);
  const saved = await write('', 'admin').send(terms).expect(201);
  expect(saved.body.dealId).not.toBe(manager.body.dealId);
  expect((await write().send(terms).expect(409)).body.error.code).toBe(
    'CONFLICT',
  );
  const dealId = saved.body.dealId;
  const adminId = f.ids.admin!;
  await f.database.user.update({
    where: { id: adminId },
    data: { role: 'agent' },
  });
  try {
    await write('', 'admin').send(terms).expect(403);
    await read(`/${dealId}`, 'admin').expect(404);
  } finally {
    await f.database.user.update({
      where: { id: adminId },
      data: { role: 'admin' },
    });
  }
  await write('', 'admin').send(terms).expect(201, saved.body);
  await f.database.session.deleteMany({ where: { userId: adminId } });
  await write('', 'admin').send(terms).expect(401);
});

it('returns exact database-wide totals across pages within the same date, ownership, and financial scope', async () => {
  const date = '2025-09-09';
  const prefix = '10000000-0000-4000-8000-';
  const count = 9011;
  const amount = 999_999_999_999n;
  const fixtureId = (position: number) =>
    prefix + String(position).padStart(12, '0');
  const lead = await f.create();
  const selectedAgent = f.ids.other!;

  // Seed distinct Won leads and deals at realistic maximum amounts without thousands of requests.
  await f.database.$executeRaw`
    WITH RECURSIVE fixture(n) AS (
      SELECT 1 UNION ALL SELECT n + 1 FROM fixture WHERE n <= ${count + 3}
    )
    INSERT INTO Lead (id, name, searchName, searchPhone, searchEmail, searchPropertyTitle, purpose, source, stage, updatedAt)
    SELECT ${prefix} || printf('%012d', n), name, searchName, searchPhone, searchEmail, searchPropertyTitle,
      purpose, source, 'won', updatedAt
    FROM fixture CROSS JOIN Lead original WHERE original.id = ${lead.id}
  `;
  await f.database.$executeRaw`
    INSERT INTO Deal (id, leadId, leadLabel, propertyId, propertyTitle, agentId, agentName, purpose,
      dealValueFils, closedOn, commissionFils, agentShareBps, agentEntitlementFils, createdById, updatedAt, voidedAt)
    SELECT id, id, name, ${propertyId}, 'Closing property',
      CASE WHEN id = ${fixtureId(count + 1)} THEN ${f.ids.agent!} ELSE ${selectedAgent} END,
      'Fixture Agent', 'sale', ${amount},
      CASE WHEN id = ${fixtureId(count + 2)} THEN '2025-09-10' ELSE ${date} END,
      ${amount}, 10000, ${amount}, ${f.ids.manager!}, updatedAt,
      CASE WHEN id = ${fixtureId(count + 3)} THEN updatedAt END
    FROM Lead WHERE id LIKE ${prefix + '%'}
  `;
  await f.database.$executeRaw`
    INSERT INTO CommissionEntry (id, dealId, kind, amountFils, occurredOn, createdById, createdByName, voidedAt)
    SELECT id, id, 'receipt', commissionFils, closedOn, createdById, 'Manager', voidedAt
    FROM Deal WHERE id LIKE ${prefix + '%'} AND id <> ${fixtureId(count + 4)}
  `;

  const scope = `?closedFrom=${date}&closedTo=${date}&collectionStatus=fully_received&paymentStatus=ready_to_pay&pageSize=1`;
  const first = await read(`${scope}&agentId=${selectedAgent}`).expect(200);
  expect(first.body.items.map((item: { id: string }) => item.id)).toEqual([
    prefix + '000000000001',
  ]);
  expect(first.body.total).toBe(count);
  const exact = (amount * BigInt(count)).toString();
  expect(first.body.summary).toMatchObject({
    commissionFils: exact,
    collectedFils: exact,
    eligiblePayoutFils: exact,
  });

  const second = await read(`${scope}&page=2`, 'other').expect(200);
  expect(second.body.items.map((item: { id: string }) => item.id)).toEqual([
    prefix + '000000000002',
  ]);
  expect(second.body.total).toBe(count);
  expect(second.body.summary).toEqual({
    agentEntitlementFils: exact,
    paidFils: '0',
    agentOutstandingFils: exact,
    eligiblePayoutFils: exact,
  });

  const emptyPage = await read(
    `${scope}&agentId=${selectedAgent}&page=${count + 1}`,
  ).expect(200);
  expect(emptyPage.body.items).toEqual([]);
  expect(emptyPage.body.summary).toEqual(first.body.summary);
  expect(emptyPage.body.total).toBe(count);
  const unmatched = await read(
    `${scope}&agentId=${selectedAgent}&status=void`,
  ).expect(200);
  expect(unmatched.body.total).toBe(0);
  expect(unmatched.body.summary.commissionFils).toBe('0');
});
