import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { authFixture } from './auth-fixture.js';

const fixture = await authFixture();
afterAll(() => fixture.close());

it('advertises the default-off portal and serves no business or invitation controls', async () => {
  const availability = await request(fixture.app).get(
    '/api/v1/public/client-portal',
  );
  expect(availability.status).toBe(200);
  expect(availability.body).toEqual({ enabled: false });
  expect(availability.headers['cache-control']).toBe('no-store');
  for (const path of [
    '/api/v1/client/saved-properties',
    '/api/v1/client/saved-properties/state',
    '/api/v1/client/viewings',
    `/api/v1/staff/leads/${randomUUID()}/client-portal`,
  ]) {
    expect((await request(fixture.app).get(path)).status).toBe(404);
  }
});
