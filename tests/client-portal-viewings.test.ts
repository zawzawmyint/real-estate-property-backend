import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { portalFixture } from './client-portal-fixture.js';

const f = await portalFixture();
afterAll(() => f.close());
afterEach(() => vi.useRealTimers());

it('joins only current client links, maps snapshots, partitions statuses and reads live CRM changes', async () => {
  const client = await f.client(),
    other = await f.client(),
    property = await f.property();
  const leads = await Promise.all([
    f.create({ email: client.email }),
    f.create({ email: client.email }),
    f.create({ email: client.email }),
  ]);
  const suffix = f.path + '/viewings';
  const read = (query = '', cookies = client.cookies) =>
    f.call('get', suffix + query, cookies);
  expect((await read()).body).toEqual({
    items: [],
    page: 1,
    pageSize: 20,
    total: 0,
  });
  const now = Date.now();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  const data = [
    { leadId: leads[0].id, offset: 0, status: 'scheduled' },
    { leadId: leads[1].id, offset: 70, status: 'scheduled' },
    { leadId: leads[1].id, offset: -1, status: 'scheduled' },
    { leadId: leads[0].id, offset: 80, status: 'cancelled' },
    { leadId: leads[1].id, offset: -3, status: 'completed' },
    { leadId: leads[2].id, offset: 40, status: 'scheduled' },
  ];
  const rows = [];
  for (const row of data) {
    rows.push(
      await f.database.viewing.create({
        data: {
          submissionId: randomUUID(),
          actorScope: 'staff',
          payloadHash: 'test',
          leadId: row.leadId,
          propertyId: property.id,
          propertyTitleSnapshot: 'Booked title',
          propertyLocationSnapshot: 'Dubai Marina',
          startsAt: new Date(now + row.offset * 60000),
          endsAt: new Date(now + (row.offset + 30) * 60000),
          status: row.status,
          feedback: 'Private staff feedback',
        },
      }),
    );
  }
  expect((await read()).body.total).toBe(0);
  for (const lead of leads.slice(0, 2)) {
    const invite = await f.database.clientLeadInvitation.create({
      data: {
        leadId: lead.id,
        issuerId: f.ids.manager!,
        leadVersion: 1,
        recipientEmail: client.email,
        tokenDigest: randomUUID(),
        status: 'accepted',
        expiresAt: new Date(now),
      },
    });
    await f.database.clientLeadLink.create({
      data: {
        leadId: lead.id,
        clientId: client.id,
        acceptedInvitationId: invite.id,
      },
    });
  }
  const first = await read('?pageSize=1'),
    second = await read('?pageSize=1&page=2');
  expect(first.headers['cache-control']).toBe('no-store');
  expect(first.body).toEqual({
    page: 1,
    pageSize: 1,
    total: 2,
    items: [
      {
        id: rows[0]!.id,
        property: {
          title: 'Booked title',
          location: 'Dubai Marina',
          publicUrl: '/properties/' + property.id,
        },
        startsAt: rows[0]!.startsAt.toISOString(),
        endsAt: rows[0]!.endsAt.toISOString(),
        status: 'scheduled',
      },
    ],
  });
  expect(second.body.items[0].id).toBe(rows[1]!.id);
  expect(
    (await read('?scope=history')).body.items.map((v: { id: string }) => v.id),
  ).toEqual([rows[3]!.id, rows[2]!.id, rows[4]!.id]);
  vi.setSystemTime(now + 1);
  expect((await read()).body.total).toBe(1);
  expect((await read('?scope=history')).body.total).toBe(4);
  expect((await read('', other.cookies)).body.total).toBe(0);
  expect((await read('?leadId=' + leads[0].id)).status).toBe(422);
  expect(
    (await f.call('post', '/api/v1/staff/viewings', client.cookies).send({}))
      .status,
  ).toBe(401);
  await f.database.property.update({
    where: { id: property.id },
    data: { availability: 'sold', title: 'Private replacement' },
  });
  await f.database.viewing.update({
    where: { id: rows[0]!.id },
    data: { status: 'cancelled' },
  });
  expect((await read()).body.items[0].property).toEqual({
    title: 'Booked title',
    location: 'Dubai Marina',
    publicUrl: null,
  });
  expect((await read('?scope=history')).body.total).toBe(4);
  expect((await f.staff('delete', leads[1].id, 'client-link')).status).toBe(
    204,
  );
  expect((await read()).body.total).toBe(0);
});
