import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { toData } from '../src/modules/properties/properties.schema.js';
import { portalFixture } from './client-portal-fixture.js';

const f = await portalFixture();
afterAll(() => f.close());
const collection = f.path + '/saved-properties';

it('reads only the verified client’s saved IDs, including unavailable listings', async () => {
  const state = collection + '/state';
  const first = await f.client(),
    second = await f.client();
  const saved = await f.property(),
    other = await f.property();
  expect((await request(f.app).get(state)).status).toBe(401);
  expect((await f.call('get', state, f.cookies.manager!)).status).toBe(403);
  expect((await f.call('get', state, first.cookies)).body).toEqual({
    propertyIds: [],
  });
  expect(
    (await f.call('get', state + '?clientId=' + second.id, first.cookies))
      .status,
  ).toBe(422);
  await f.database.clientSavedProperty.createMany({
    data: [
      { clientId: first.id, propertyId: saved.id },
      { clientId: second.id, propertyId: other.id },
    ],
  });
  await f.database.property.update({
    where: { id: saved.id },
    data: { publishingState: 'archived' },
  });
  const result = await f.call('get', state, first.cookies);
  expect(result.status).toBe(200);
  expect(result.headers['cache-control']).toBe('no-store');
  expect(result.body).toEqual({ propertyIds: [saved.id] });
  expect((await f.call('get', state, second.cookies)).body).toEqual({
    propertyIds: [other.id],
  });
});

it('requires a live client identity and validates filters, origin and body', async () => {
  expect((await request(f.app).get(collection)).status).toBe(401);
  expect(
    (await request(f.app).get(collection).set('Cookie', f.cookies.manager!))
      .status,
  ).toBe(403);
  const { cookies } = await f.client();
  expect(
    (await f.call('get', collection + '?page=9007199254740991', cookies)).body,
  ).toEqual({
    items: [],
    page: Number.MAX_SAFE_INTEGER,
    pageSize: 20,
    total: 0,
  });
  for (const query of [
    'clientId=other',
    'page=1&page=2',
    'pageSize=51',
    'page=0',
  ]) {
    expect(
      (await f.call('get', collection + '?' + query, cookies)).status,
    ).toBe(422);
  }
  const path = collection + '/' + randomUUID();
  expect((await request(f.app).put(path).set('Cookie', cookies)).status).toBe(
    403,
  );
  expect(
    (await f.call('put', path, cookies).send({ clientId: 'other' })).status,
  ).toBe(422);
  expect((await f.call('put', path, cookies)).status).toBe(404);
});

it('saves independently, matches the public DTO and redacts or removes unavailable listings', async () => {
  const a = await f.client(),
    b = await f.client(),
    p = await f.property();
  const path = collection + '/' + p.id;
  await f.database.property.update({
    where: { id: p.id },
    data: toData({ titleAr: 'منزل للبيع', descriptionAr: 'وصف العقار' }),
  });
  for (let i = 0; i < 2; i++)
    expect((await f.call('put', path, a.cookies)).body).toEqual({
      propertyId: p.id,
      saved: true,
    });
  expect((await f.call('delete', path, b.cookies)).status).toBe(204);
  expect((await f.call('get', collection, b.cookies)).body.total).toBe(0);
  const result = await f.call('get', collection, a.cookies);
  expect(result.body.items[0].property.titleAr).toBe('منزل للبيع');
  expect(result.body.items[0].property).not.toHaveProperty('descriptionAr');
  await f.call('post', '/api/v1/client-auth/sign-out', a.cookies).send({});
  expect((await f.call('get', collection, a.cookies)).status).toBe(401);
  a.cookies = await f.login(a.email);
  expect((await f.call('get', collection, a.cookies)).body).toEqual(
    result.body,
  );
  expect(result.headers['cache-control']).toBe('no-store');
  const publicRows = await request(f.app).get('/api/v1/properties');
  expect(result.body).toEqual({
    page: 1,
    pageSize: 20,
    total: 1,
    items: [
      {
        propertyId: p.id,
        savedAt: expect.any(String),
        available: true,
        property: publicRows.body.items.find(
          (row: { id: string }) => row.id === p.id,
        ),
      },
    ],
  });
  await f.database.property.update({
    where: { id: p.id },
    data: { publishingState: 'archived' },
  });
  expect((await f.call('put', path, a.cookies)).status).toBe(200);
  expect((await f.call('put', path, b.cookies)).status).toBe(404);
  expect((await f.call('get', collection, a.cookies)).body.items).toEqual([
    {
      propertyId: p.id,
      savedAt: expect.any(String),
      available: false,
      property: null,
    },
  ]);
  await f.database.property.delete({ where: { id: p.id } });
  expect((await f.call('get', collection, a.cookies)).body.total).toBe(0);
  for (let i = 0; i < 2; i++)
    expect((await f.call('delete', path, a.cookies)).status).toBe(204);
});

it('serializes two new saves at 199, permits an existing save at capacity and paginates ties deterministically', async () => {
  const a = await f.client();
  const ids = Array.from({ length: 201 }, () => randomUUID());
  await f.database.property.createMany({
    data: ids.map((id) => ({
      id,
      title: 'Bound',
      purpose: 'sale',
      publishingState: 'published',
    })),
  });
  const savedAt = new Date('2026-01-01');
  await f.database.clientSavedProperty.createMany({
    data: ids
      .slice(0, 199)
      .map((propertyId) => ({ clientId: a.id, propertyId, savedAt })),
  });
  const results = await Promise.all(
    ids.slice(199).map((id) => f.call('put', collection + '/' + id, a.cookies)),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(results.find((r) => r.status === 409)?.body.error.code).toBe(
    'SAVED_PROPERTY_LIMIT',
  );
  const idsAtLimit = await f.call('get', collection + '/state', a.cookies);
  expect(idsAtLimit.body).toEqual({
    propertyIds: [
      ...ids.slice(0, 199),
      results.find((r) => r.status === 200)!.body.propertyId,
    ].sort(),
  });
  expect(
    (await f.call('put', collection + '/' + ids[0], a.cookies)).status,
  ).toBe(200);
  const result = await f.call(
    'get',
    collection + '?page=2&pageSize=5',
    a.cookies,
  );
  expect(result.body.total).toBe(200);
  expect(
    result.body.items.map((item: { propertyId: string }) => item.propertyId),
  ).toEqual(ids.slice(0, 199).sort().slice(4, 9));
});
