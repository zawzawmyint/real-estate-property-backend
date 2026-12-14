import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { expect, vi } from 'vitest';
import { leadFixture } from './lead-fixture.js';
import type { EmailSender } from '../src/modules/email/email.sender.js';

export async function portalFixture(documents = false) {
  const sender: EmailSender = {
    send: vi.fn(async () => ({})),
    close() {},
    activeCount: () => 0,
  };
  const f = await leadFixture({ documents, clientPortal: { sender } });
  const path = '/api/v1/client';
  const password = 'Verified-test-password-123!';

  async function client(email = `${randomUUID()}@portal.test`) {
    const id = randomUUID();
    await f.database.clientUser.create({
      data: {
        id,
        name: 'Client',
        email,
        emailVerified: true,
        accounts: {
          create: {
            id: randomUUID(),
            providerId: 'credential',
            accountId: id,
            password: await hashPassword(password),
          },
        },
      },
    });
    return { id, email, cookies: await login(email) };
  }

  async function login(email: string) {
    const result = await request(f.app)
      .post('/api/v1/client-auth/sign-in/email')
      .set('Origin', f.env.APP_ORIGIN)
      .send({ email, password });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    const cookies = (result.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    return cookies;
  }

  function call(
    method: 'get' | 'post' | 'put' | 'delete',
    url: string,
    cookies: string,
  ) {
    const http = request(f.app);
    return http[method](url)
      .set('Cookie', cookies)
      .set('Origin', f.env.APP_ORIGIN);
  }
  function staff(
    method: 'get' | 'post' | 'delete',
    leadId: string,
    suffix: string,
    role = 'manager',
  ) {
    return call(
      method,
      `/api/v1/staff/leads/${leadId}/${suffix}`,
      f.cookies[role]!,
    );
  }
  function property() {
    return f.database.property.create({
      data: {
        title: 'Public listing',
        purpose: 'sale',
        publishingState: 'published',
        city: 'Dubai',
        ownerName: 'Private owner',
        photos: {
          create: {
            storageKey: `${randomUUID()}.webp`,
            position: 0,
            width: 10,
            height: 10,
          },
        },
      },
    });
  }
  return { ...f, sender, client, login, call, staff, property, path };
}
