import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { portalFixture } from './client-portal-fixture.js';
const f = await portalFixture(true);
afterAll(() => f.close());
const client = await f.client();
const png = await sharp({
  create: { width: 5, height: 5, channels: 3, background: 'white' },
})
  .png()
  .toBuffer();
const path = '/api/v1/client/documents/';
const clientGet = (suffix: string) =>
  f.call('get', path + suffix, client.cookies);
const post = (suffix: string, key = randomUUID()) =>
  f.call('post', path + suffix, client.cookies).set('Idempotency-Key', key);
async function linked(role = 'agent') {
  const lead = await f.create({ email: client.email }, role);
  const link = await linkClient(lead.id);
  const staff = (
    method: 'get' | 'delete' | 'post',
    suffix: string,
    who = role,
  ) =>
    f
      .staff(method, lead.id, 'documents/' + suffix, who)
      .set('Idempotency-Key', randomUUID());
  const create = async (type = 'passport') => {
    const result = await staff('post', 'requests').send({
      items: [{ type }],
      linkRevision: link,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body.items[0].id as string;
  };
  return { id: lead.id, link, staff, create };
}
async function linkClient(leadId: string) {
  const invite = await f.database.clientLeadInvitation.create({
    data: {
      leadId,
      recipientEmail: client.email,
      issuerId: f.ids.manager!,
      leadVersion: 1,
      tokenDigest: randomUUID(),
      status: 'accepted',
      expiresAt: new Date(Date.now() + 60000),
      link: { create: { leadId, clientId: client.id } },
    },
  });
  return invite.id;
}
it('isolates two grants on one version, rejects a foreign client and revokes only the selected enquiry', async () => {
  const first = await linked(),
    second = await linked('other');
  const r1 = await first.create(),
    r2 = await second.create();
  const key = randomUUID();
  const upload = () =>
    post('library', key)
      .field('metadata', JSON.stringify({ type: 'passport' }))
      .attach('files', png, 'front.png')
      .attach('files', png, 'back.png');
  const result = await upload();
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  const v = result.body.currentVersion;
  expect(v.files).toHaveLength(2);
  expect((await upload()).body.currentVersion.versionId).toBe(v.versionId);
  const versionId = v.versionId;
  const foreign = await f.client();
  await f
    .call('post', path + 'requests/' + r1 + '/submit', foreign.cookies)
    .set('Idempotency-Key', randomUUID())
    .send({ expectedRevision: 1, versionId })
    .expect(404);
  for (const id of [r1, r2])
    await post('requests/' + id + '/submit')
      .send({ expectedRevision: 1, versionId })
      .expect(200);
  const file = async (s: typeof first) => {
    const row = (await s.staff('get', 'requests').expect(200)).body.items[0];
    expect(row.submission.versionId).toBeUndefined();
    return (
      'requests/' +
      row.id +
      '/files/' +
      row.submission.files[0].fileId +
      '?mode=download'
    );
  };
  const one = await file(first),
    two = await file(second);
  expect(one.split('/')[3]).not.toBe(two.split('/')[3]);
  await first.staff('get', one, 'other').expect(404);
  await first.staff('get', one).expect(200);
  await first
    .staff('post', 'requests/' + r1 + '/review')
    .send({ expectedRevision: 2, decision: 'verify' })
    .expect(200);
  await first
    .staff('post', 'requests/' + r1 + '/review')
    .send({ expectedRevision: 2, decision: 'reject', reason: 'invalid' })
    .expect(409);
  const grants = (await clientGet('library')).body.items[0].grants;
  expect(grants).toHaveLength(2);
  const grant = await f.database.documentAccessGrant.findFirstOrThrow({
    where: { requestId: r1 },
  });
  await f
    .call('delete', path + 'grants/' + grant.id, client.cookies)
    .set('Idempotency-Key', randomUUID())
    .set('If-Match', '1')
    .expect(204);
  await first.staff('get', one).expect(404);
  await first.staff('get', one, 'manager').expect(404);
  await second.staff('get', two).expect(200);
  const open = await second.create('bank_statement');
  expect((await first.staff('get', 'requests')).body.items[0].status).toBe(
    'awaiting_upload',
  );
  await f
    .write('patch', '/' + second.id + '/assignment')
    .send({ expectedVersion: 1, assignedAgentId: f.ids.agent })
    .expect(200);
  await second.staff('get', two).expect(404);
  await second.staff('get', two, 'agent').expect(200);
  await post('requests/' + open + '/submit')
    .field('metadata', JSON.stringify({ expectedRevision: 1 }))
    .attach('files', png, 'statement.png')
    .expect(409);
  await f.staff('delete', second.id, 'client-link').expect(204);
  await linkClient(second.id);
  await second.staff('get', two, 'agent').expect(404);
  expect((await clientGet('library')).body.items[0].grants).toEqual([]);
});
it('revises requests and retires document notifications when reassigned with documents disabled', async () => {
  const lead = await linked('other');
  const submitted = await lead.create();
  const pending = await lead.create('bank_statement');
  await post('requests/' + submitted + '/submit')
    .field('metadata', JSON.stringify({ expectedRevision: 1 }))
    .attach('files', png, 'passport.png')
    .expect(200);
  const notice = await f.database.notification.findFirstOrThrow({
    where: { leadId: lead.id, type: 'document_submitted', retiredAt: null },
  });
  expect(notice.recipientId).toBe(f.ids.other);

  const disabled = createApp(
    {
      ...f.env,
      DOCUMENTS_ENABLED: false,
      EMAIL_DOCUMENT_NOTIFICATIONS_ENABLED: true,
    },
    f.auth,
    f.database,
  );
  try {
    await request(disabled)
      .patch('/api/v1/staff/leads/' + lead.id + '/assignment')
      .set('Cookie', f.cookies.manager!)
      .set('Origin', f.env.APP_ORIGIN)
      .send({ expectedVersion: 1, assignedAgentId: f.ids.agent })
      .expect(200);
  } finally {
    disabled.closeNotificationStreams();
  }

  expect(
    await f.database.documentRequest.findUniqueOrThrow({
      where: { id: pending },
    }),
  ).toMatchObject({ status: 'awaiting_upload', revision: 2 });
  expect(
    await f.database.notification.findUniqueOrThrow({
      where: { id: notice.id },
    }),
  ).toMatchObject({ retiredAt: expect.any(Date) });
  expect(
    await f.database.emailNotification.count({
      where: { leadId: lead.id, kind: 'CLIENT_DOCUMENT_UPDATE' },
    }),
  ).toBe(0);
});

it('shares an exact agency version, accepts returns and blocks stale links after closure', async () => {
  const s = await linked();
  const record = await s
    .staff('post', 'records')
    .field('metadata', JSON.stringify({ type: 'contract' }))
    .attach('files', png, 'contract.png')
    .expect(201);
  const v = record.body.version;
  const share = await s
    .staff('post', 'records/' + v.documentId + '/shares')
    .send({ expectedRevision: 1, versionId: v.versionId, linkRevision: s.link })
    .expect(201);
  const url =
    'shared/' +
    share.body.shareId +
    '/files/' +
    v.files[0].fileId +
    '?mode=preview';
  await clientGet(url).expect(200);
  await s
    .staff('delete', 'shares/' + share.body.shareId)
    .set('If-Match', '1')
    .expect(204);
  await clientGet(url).expect(404);
  const id = await s.create('contract');
  const submit = (expectedRevision: number) =>
    post('requests/' + id + '/submit')
      .field('metadata', JSON.stringify({ expectedRevision }))
      .attach('files', png, 'signed.png');
  await submit(1).expect(200);
  await s
    .staff('post', 'requests/' + id + '/review')
    .send({ expectedRevision: 2, decision: 'reject', reason: 'Please sign' })
    .expect(200);
  await submit(3).expect(200);
  await s
    .staff('post', 'requests/' + id + '/review')
    .send({ expectedRevision: 4, decision: 'verify' })
    .expect(200);
  expect((await s.staff('get', 'requests')).body.verified).toBe(1);
  await f
    .write('patch', '/' + s.id + '/stage')
    .send({ expectedVersion: 1, stage: 'lost' })
    .expect(200);
  await s.staff('get', 'records').expect(404);
  await s.staff('get', 'records', 'manager').expect(200);
  await f
    .write('patch', '/' + s.id + '/stage')
    .send({ expectedVersion: 2, stage: 'new' })
    .expect(200);
  expect((await s.staff('get', 'requests')).body.items[0].status).toBe(
    'cancelled',
  );
  expect((await s.staff('get', 'records')).body.items).toEqual([]);
});

it('cancellation cuts off all record, request and shared routes including previously issued handles', async () => {
  const s = await linked();
  const id = await s.create('contract');
  const submission = await s
    .staff('post', 'requests/' + id + '/submission')
    .field(
      'metadata',
      JSON.stringify({ expectedRevision: 1, linkRevision: s.link }),
    )
    .attach('files', png, 'copy.png')
    .expect(200);
  const { documentId, versionId, files } = submission.body.submission;
  const file = '/files/' + files[0].fileId + '?mode=download';
  const record = 'records/' + documentId;
  const shared = await s
    .staff('post', record + '/shares')
    .send({ versionId, expectedRevision: 1, linkRevision: s.link })
    .expect(201);
  await s
    .staff('post', record + '/versions')
    .field('metadata', JSON.stringify({ expectedRevision: 2 }))
    .attach('files', png, 'later.png')
    .expect(409);
  await s
    .staff('post', 'requests/' + id + '/cancel')
    .send({ expectedRevision: 2, linkRevision: s.link })
    .expect(200);
  await s.staff('get', record + file).expect(404);
  await s.staff('get', record + file, 'admin').expect(404);
  await s.staff('get', 'requests/' + id + file).expect(404);
  await clientGet('shared/' + shared.body.shareId + file).expect(404);
  expect((await s.staff('get', 'records')).body.items).toEqual([]);
});

it('pins library versions and rejects an obsolete upload receipt after a replacement', async () => {
  const key = randomUUID();
  const upload = () =>
    post('library', key)
      .field('metadata', JSON.stringify({ type: 'residence_visa' }))
      .attach('files', png, 'visa.png');
  const created = await upload().expect(201);
  const v = created.body.currentVersion;
  const s = await linked();
  const id = await s.create('residence_visa');
  await post('requests/' + id + '/submit')
    .send({ expectedRevision: 1, versionId: v.versionId })
    .expect(200);
  const updated = await post('library/' + v.documentId + '/versions')
    .field('metadata', JSON.stringify({ expectedRevision: 1 }))
    .attach('files', png, 'renewed.png')
    .expect(201);
  expect(updated.body.currentVersion.versionId).not.toEqual(v.versionId);
  expect(updated.body.grants[0].versionId).toEqual(v.versionId);
  await upload().expect(409);
});

it('serializes review and revocation and never restores the grant through replay', async () => {
  const s = await linked();
  const id = await s.create('emirates_id');
  const req = 'requests/' + id;
  const reminder = { linkRevision: s.link, expectedRevision: 1 };
  await s
    .staff('post', req + '/remind')
    .send(reminder)
    .expect(204);
  await s
    .staff('post', req + '/remind')
    .send({ ...reminder, expectedRevision: 2 })
    .expect(429);
  const key = randomUUID();
  const submit = () =>
    post(req + '/submit', key)
      .field('metadata', JSON.stringify({ expectedRevision: 2 }))
      .attach('files', png, 'id.png');
  await submit().expect(200);
  const grant = await f.database.documentAccessGrant.findFirstOrThrow({
    where: { requestId: id },
  });
  const revokeKey = randomUUID();
  const revoke = () =>
    f
      .call('delete', path + 'grants/' + grant.id, client.cookies)
      .set('Idempotency-Key', revokeKey)
      .set('If-Match', '1');
  const [review, withdrawal] = await Promise.all([
    s
      .staff('post', req + '/review')
      .send({ expectedRevision: 3, decision: 'verify' }),
    revoke(),
  ]);
  expect([200, 409]).toContain(review.status);
  expect(withdrawal.status).toBe(204);
  await revoke().expect(204);
  await submit().expect(409);
  const row = (await s.staff('get', 'requests')).body.items[0];
  expect(row).toMatchObject({ status: 'awaiting_upload', submission: null });
  expect(
    await f.database.documentAccessGrant.count({
      where: { requestId: id, revokedAt: null },
    }),
  ).toBe(0);
});
