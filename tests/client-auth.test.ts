import { createHmac, createHash } from 'node:crypto';
import { createEmailVerificationToken } from 'better-auth/api';
import { createClientPortalRuntime } from '../src/modules/client-auth/client-auth.runtime.js';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import type {
  EmailMessage,
  EmailSender,
} from '../src/modules/email/email.sender.js';
import { createPortalLimits } from '../src/modules/client-auth/client-auth.limits.js';
import { authFixture, testSecret } from './auth-fixture.js';

const base = '/api/v1/client-auth/';
const client = {
  email: 'client@example.test',
  name: 'Client',
  password: 'correct horse client',
};

describe('client email authentication', () => {
  let fixture: Awaited<ReturnType<typeof authFixture>>;
  let messages: EmailMessage[];
  let sender: EmailSender;
  const post = (path: string) =>
    request(fixture.app)
      .post(base + path)
      .set('Origin', fixture.env.APP_ORIGIN);
  const get = (path: string) => request(fixture.app).get(base + path);
  const tokenInLastMail = (path: string) => {
    const mail = messages.at(-1)!;
    const url = new URL(
      mail.text.split('\n').find((line) => line.startsWith('http'))!,
    );
    expect(mail.to).toBe(client.email);
    expect(url.origin).toBe(fixture.env.APP_ORIGIN);
    expect(url.pathname).toBe('/portal/' + path);
    expect(url.search).toBe('');
    return new URLSearchParams(url.hash.slice(1)).get('token')!;
  };
  const login = () =>
    post('sign-in/email').send({
      email: client.email,
      password: client.password,
    });
  const verify = (token: string) => get('verify-email').query({ token });
  const register = () => post('sign-up/email').send(client);
  function advanceMailWindow() {
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
  }
  beforeEach(async () => {
    messages = [];
    sender = {
      async send(message) {
        messages.push(message);
        return {};
      },
      close: vi.fn(),
      activeCount: () => 0,
    };
    fixture = await authFixture({ clientPortal: { sender } });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fixture?.close();
  });

  it('discards a login that verified the previous password before the reset committed', async () => {
    await register();
    await verify(tokenInLastMail('verify-email'));
    await post('request-password-reset').send({ email: client.email });
    const token = tokenInLastMail('reset-password');
    const context = await fixture.portalRuntime!.auth.$context;
    const verifyPassword = context.password.verify;
    let signalVerified!: () => void;
    let resumeLogin!: () => void;
    const verified = new Promise<void>((resolve) => {
      signalVerified = resolve;
    });
    const resumed = new Promise<void>((resolve) => {
      resumeLogin = resolve;
    });
    vi.spyOn(context.password, 'verify').mockImplementationOnce(
      async (input) => {
        const valid = await verifyPassword(input);
        signalVerified();
        await resumed;
        return valid;
      },
    );
    const pending = login().then((response) => response);
    await verified;
    try {
      const reset = await post('reset-password').send({
        token,
        newPassword: 'replacement password',
      });
      expect(reset.status).toBe(200);
    } finally {
      resumeLogin();
    }
    const result = await pending;
    expect(result.status).toBe(401);
    expect(result.headers['set-cookie']).toBeUndefined();
    expect(await fixture.database.clientSession.count()).toBe(0);
    expect(
      (
        await post('sign-in/email').send({
          email: client.email,
          password: 'replacement password',
        })
      ).status,
    ).toBe(200);
  });

  it('keeps client signing independent of the staff rotation environment', async () => {
    vi.stubEnv(
      'BETTER_AUTH_SECRETS',
      '2:rotated-staff-only-test-signing-secret',
    );
    try {
      const runtime = createClientPortalRuntime(
        fixture.env,
        fixture.database,
        sender,
      );
      expect(
        (await runtime.auth.$context).secret === fixture.env.CLIENT_AUTH_SECRET,
      ).toBe(true);
      runtime.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('registers normalized identities, verifies exactly once without signing in, and separates same-email staff and client sessions', async () => {
    await fixture.operator.create(
      { ...client, role: 'admin', password: 'staff password only' },
      true,
    );
    const signup = await post('sign-up/email').send({
      ...client,
      email: ' CLIENT@example.test ',
      name: ' Client ',
    });
    expect(signup.status, JSON.stringify(signup.body)).toBe(200);
    expect(signup.body).toEqual({ status: true });
    expect(signup.headers['set-cookie']).toBeUndefined();
    expect((await login()).status).toBe(403);
    expect(await fixture.database.clientSession.count()).toBe(0);
    expect(await fixture.database.lead.count()).toBe(0);
    expect(
      (await request(fixture.app).get('/api/v1/client/saved-properties'))
        .status,
    ).toBe(401);
    const token = tokenInLastMail('verify-email');
    const expired = await createEmailVerificationToken(
      fixture.env.CLIENT_AUTH_SECRET!,
      client.email,
      undefined,
      -3600,
    );
    expect((await verify(expired)).status).toBeGreaterThanOrEqual(400);
    expect(
      (
        await fixture.database.clientUser.findUniqueOrThrow({
          where: { email: client.email },
        })
      ).emailVerified,
    ).toBe(false);
    for (let i = 0; i < 2; i++) {
      const result = await verify(token);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      expect(result.headers['set-cookie']).toBeUndefined();
    }
    expect(await fixture.database.clientSession.count()).toBe(0);
    const clientLogin = await login();
    expect(clientLogin.status, JSON.stringify(clientLogin.body)).toBe(200);
    const setCookie = String(clientLogin.headers['set-cookie']);
    expect(setCookie).toMatch(/^agency\.client\.session=/);
    expect(setCookie).toContain('HttpOnly');
    const cookie = setCookie.split(';')[0]!;
    expect(
      (await get('get-session').set('Cookie', cookie)).body.user,
    ).toMatchObject({ name: 'Client', emailVerified: true });
    expect(
      (
        await request(fixture.app)
          .get('/api/v1/auth/get-session')
          .set('Cookie', cookie)
      ).body,
    ).toBeNull();
    const staff = await request(fixture.app)
      .post('/api/v1/auth/sign-in/email')
      .set('Origin', fixture.env.APP_ORIGIN)
      .send({
        email: client.email,
        password: 'staff password only',
        rememberMe: true,
      });
    const staffCookie = String(staff.headers['set-cookie']).split(';')[0]!;
    expect(staff.status).toBe(200);
    expect(
      (await get('get-session').set('Cookie', staffCookie)).body,
    ).toBeNull();
    expect(
      (
        await request(fixture.app)
          .post('/api/v1/auth/sign-up/email')
          .send(client)
      ).status,
    ).toBe(404);
    expect((await post('sign-out').set('Cookie', cookie).send({})).status).toBe(
      200,
    );
    expect((await get('get-session').set('Cookie', cookie)).body).toBeNull();
    expect(await fixture.database.session.count()).toBe(1);
  });

  it('consumes reset once, enforces expiry, and revokes every existing client session', async () => {
    await register();
    await verify(tokenInLastMail('verify-email'));
    const cookie = String((await login()).headers['set-cookie']).split(';')[0]!;
    await login();
    expect(await fixture.database.clientSession.count()).toBe(2);
    advanceMailWindow();
    expect(
      (await post('request-password-reset').send({ email: client.email })).body,
    ).toEqual({ status: true });
    const expired = tokenInLastMail('reset-password');
    await fixture.database.clientVerification.updateMany({
      data: { expiresAt: new Date(0) },
    });
    expect(
      (
        await post('reset-password').send({
          token: expired,
          newPassword: 'replacement password',
        })
      ).status,
    ).toBe(400);
    advanceMailWindow();
    await post('request-password-reset').send({ email: client.email });
    const token = tokenInLastMail('reset-password');
    const reset = () =>
      post('reset-password').send({
        token,
        newPassword: 'replacement password',
      });
    expect((await reset()).status).toBe(200);
    expect((await get('get-session').set('Cookie', cookie)).body).toBeNull();
    expect(await fixture.database.clientSession.count()).toBe(0);
    expect((await reset()).status).toBe(400);
    expect((await login()).status).toBe(401);
    expect(
      (
        await post('sign-in/email').send({
          email: client.email,
          password: 'replacement password',
        })
      ).status,
    ).toBe(200);
  });

  it('acknowledges mail failure, duplicate signup and unknown mail requests without revealing accounts; resend recovers', async () => {
    vi.spyOn(sender, 'send').mockRejectedValueOnce(new Error('SMTP failed'));
    expect((await register()).body).toEqual({ status: true });
    expect(messages).toHaveLength(0);
    advanceMailWindow();
    expect((await register()).body).toEqual({ status: true });
    expect(await fixture.database.clientUser.count()).toBe(1);
    advanceMailWindow();
    expect(
      (await post('send-verification-email').send({ email: client.email }))
        .body,
    ).toEqual({ status: true });
    expect((await verify(tokenInLastMail('verify-email'))).status).toBe(200);
    for (const endpoint of [
      'send-verification-email',
      'request-password-reset',
    ]) {
      const mail = await post(endpoint).send({
        email: endpoint + '@example.test',
      });
      expect(mail.body).toEqual({ status: true });
    }
    expect(messages).toHaveLength(1);
  });

  it('rejects arbitrary callbacks, privilege fields, oversized bodies and untrusted write origins', async () => {
    expect(
      (
        await request(fixture.app)
          .post(base + 'sign-up/email')
          .send(client)
      ).status,
    ).toBe(403);
    expect(
      (await post('sign-up/email').send({ ...client, role: 'admin' })).status,
    ).toBe(400);
    expect(
      (await post('sign-up/email').send({ ...client, emailVerified: true }))
        .status,
    ).toBe(400);
    expect(
      (await post('sign-up/email').send({ ...client, name: 'a'.repeat(17000) }))
        .status,
    ).toBe(413);
    expect(
      (
        await post('sign-up/email').send({
          ...client,
          callbackURL: 'https://wrong.test',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await post('request-password-reset').send({
          email: client.email,
          redirectTo: fixture.env.APP_ORIGIN + '/crm',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await get('verify-email').query({
          token: 'no',
          callbackURL: 'https://wrong.test',
        })
      ).status,
    ).toBe(400);
    expect((await post('change-email').send({})).status).toBe(404);
    expect((await post('admin/create-user').send({})).status).toBe(404);
    expect(await fixture.database.clientUser.count()).toBe(0);
  });

  it('uses only authenticated ingress identities for production credential limits', async () => {
    fixture.env.NODE_ENV = 'production';
    fixture.env.INQUIRY_RELAY_SECRET = 'test-only-restricted-ingress-secret';
    const credentials = {
      email: 'missing@example.test',
      password: client.password,
    };
    const rejected = await post('sign-in/email')
      .set('x-forwarded-for', '203.0.113.1')
      .send(credentials);
    expect(rejected.status).toBe(403);
    const key = createHash('sha256').update('ingress-client-a').digest('hex');
    const signature = createHmac('sha256', fixture.env.INQUIRY_RELAY_SECRET)
      .update(key)
      .digest('hex');
    expect(
      (
        await post('sign-in/email')
          .set('x-inquiry-client-key', key)
          .set('x-inquiry-relay-signature', 'f'.repeat(64))
          .send(credentials)
      ).status,
    ).toBe(403);
    expect(
      (
        await post('sign-in/email')
          .set('x-inquiry-client-key', key)
          .set('x-inquiry-relay-signature', signature)
          .send(credentials)
      ).status,
    ).toBe(401);
  });

  it('allows account verification, recovery and a staff connection email for the same recipient in one minute', async () => {
    await register();
    await verify(tokenInLastMail('verify-email'));
    await fixture.portalRuntime!.sendInvitation(
      client.email,
      'test-token',
      new Date(Date.now() + 604800000),
      'actor',
    );
    const invitation = messages.at(-1)!;
    expect(invitation.subject).toBe('Connect your account');
    expect(invitation.text).toContain(
      fixture.env.APP_ORIGIN + '/portal/invitations/accept#token=test-token',
    );
    expect(
      (await post('request-password-reset').send({ email: client.email }))
        .status,
    ).toBe(200);
    expect(messages).toHaveLength(3);
  });
  it('limits mail recipients and normalized credentials, and emits Retry-After', async () => {
    await register();
    const resend = await post('send-verification-email').send({
      email: ' Client@example.test ',
    });
    expect(resend.status).toBe(429);
    expect(Number(resend.headers['retry-after'])).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) await login();
    expect((await login()).status).toBe(429);
  });
});

it('enforces portal IP, staff actor, hourly recipient and shared submission budgets', () => {
  const limits = createPortalLimits(1);
  for (let i = 0; i < 10; i++) limits.credentials('peer', String(i));
  expect(() => limits.credentials('peer', 'other')).toThrow();
  for (let i = 0; i < 10; i++) limits.invitation('actor');
  expect(() => limits.invitation('actor')).toThrow();
  limits.submission();
  expect(() => limits.submission()).toThrow();
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now');
  try {
    for (let i = 0; i < 5; i++) {
      clock.mockReturnValue(start + i * 61_000);
      limits.mailRequest('recipient', 'verification');
    }
    clock.mockReturnValue(start + 5 * 61_000);
    expect(() => limits.mailRequest('recipient', 'verification')).toThrow();
  } finally {
    clock.mockRestore();
  }
});

it('defaults off and validates independent secrets, explicit origin, SMTP and provider budget before enabling', () => {
  expect(
    parseEnv({ BETTER_AUTH_SECRET: testSecret }).CLIENT_PORTAL_ENABLED,
  ).toBe(false);
  const env = {
    BETTER_AUTH_SECRET: testSecret,
    CLIENT_PORTAL_ENABLED: 'true',
    CLIENT_AUTH_SECRET: 'separate-and-independent-test-secret',
    CLIENT_PORTAL_MAIL_MAX_PER_HOUR: '60',
    APP_ORIGIN: 'http://localhost:3100',
    SMTP_HOST: 'localhost',
    SMTP_FROM: 'from@example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_REPLY_TO: 'reply@example.test',
  };
  expect(parseEnv(env).CLIENT_PORTAL_ENABLED).toBe(true);
  for (const invalid of [
    { CLIENT_AUTH_SECRET: testSecret },
    {
      BETTER_AUTH_SECRETS: '2:another-staff-secret,1:' + env.CLIENT_AUTH_SECRET,
    },
    { CLIENT_AUTH_SECRET: '' },
    { APP_ORIGIN: undefined },
    { SMTP_HOST: '' },
    { CLIENT_PORTAL_MAIL_MAX_PER_HOUR: '' },
  ])
    expect(() => parseEnv({ ...env, ...invalid })).toThrow();
});
