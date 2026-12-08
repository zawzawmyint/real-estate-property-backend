import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { portalFixture } from './client-portal-fixture.js';

const f = await portalFixture();
afterAll(() => f.close());
const send = (leadId: string, role = 'manager', expectedVersion = 1) =>
  f.staff('post', leadId, 'client-invitations', role).send({ expectedVersion });
const status = (leadId: string, role = 'manager') =>
  f.staff('get', leadId, 'client-portal', role);
const accept = (token: string, cookies: string) =>
  f.call('post', f.path + '/invitations/accept', cookies).send({ token });

it('submits only the configured fragment link and throttles a repeat without displacing the pending invite', async () => {
  const email = 'captured-invite@portal.test';
  const lead = await f.create({ email, name: 'Private contact name' }, 'agent');
  const issue = await send(lead.id, 'agent');
  expect(issue.status).toBe(201);
  const message = vi.mocked(f.sender.send).mock.calls.at(-1)![0];
  const url = new URL(
    message.text
      .split(/\s+/)
      .find((word) => word.startsWith(f.env.APP_ORIGIN))!,
  );
  expect([message.to, url.origin, url.pathname, url.search]).toEqual([
    email,
    f.env.APP_ORIGIN,
    '/portal/invitations/accept',
    '',
  ]);
  expect(url.hash).toMatch(/^#token=[A-Za-z0-9_-]{43}$/);
  expect(message.html).toContain(url.href);
  expect(message.text).not.toContain('Private contact name');
  expect(message.text).not.toContain(lead.id);
  const repeat = await send(lead.id, 'manager');
  expect(repeat.status).toBe(429);
  expect(Number(repeat.headers['retry-after'])).toBeGreaterThan(0);
  expect((await status(lead.id)).body.pendingInvitation.id).toBe(
    issue.body.invitationId,
  );
  expect(
    await f.database.clientLeadInvitation.count({ where: { leadId: lead.id } }),
  ).toBe(1);
});

it('checks active staff, assignment, current version and email before sending', async () => {
  const lead = await f.create({ email: 'target@invite.test' }, 'agent');
  expect((await status(lead.id, 'agent')).body).toEqual({
    linked: false,
    pendingInvitation: null,
  });
  expect((await status(lead.id, 'other')).status).toBe(404);
  expect((await send(lead.id, 'other')).status).toBe(404);
  expect(
    (
      await f.staff(
        'delete',
        lead.id,
        'client-invitations/' + randomUUID(),
        'other',
      )
    ).status,
  ).toBe(404);
  expect((await send(lead.id, 'manager', 9)).body.error.code).toBe(
    'LEAD_CHANGED',
  );
  expect(
    (
      await f
        .staff('post', lead.id, 'client-invitations')
        .send({ expectedVersion: 1, email: 'other@test.com' })
    ).status,
  ).toBe(422);
  await f.database.lead.update({
    where: { id: lead.id },
    data: { email: null },
  });
  expect((await send(lead.id)).body.error.code).toBe('LEAD_EMAIL_REQUIRED');
});

it('stages a digest without granting access, checks the recipient, and bounds replay to the exact link', async () => {
  const client = await f.client(),
    wrong = await f.client();
  const lead = await f.create({ email: client.email }, 'agent');
  let token = '';
  const delivery = vi
    .spyOn(f.portalRuntime!, 'sendInvitation')
    .mockImplementation(async (recipient, raw) => {
      expect(recipient).toBe(client.email);
      token = raw;
      const row = await f.database.clientLeadInvitation.findUniqueOrThrow({
        where: { tokenDigest: createHash('sha256').update(raw).digest('hex') },
      });
      expect(row.status).toBe('staged');
      expect(JSON.stringify(row)).not.toContain(raw);
      expect((await accept(raw, client.cookies)).body.error.code).toBe(
        'INVITATION_INVALID',
      );
    });
  try {
    const issue = await send(lead.id, 'agent');
    expect(issue.status).toBe(201);
    expect(issue.body).toEqual({
      invitationId: expect.any(String),
      expiresAt: expect.any(String),
      delivery: 'submitted',
    });
    expect((await status(lead.id)).body.pendingInvitation).toEqual({
      id: issue.body.invitationId,
      expiresAt: issue.body.expiresAt,
      valid: true,
    });
    expect((await accept(token, wrong.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    const responses = await Promise.all([
      accept(token, client.cookies),
      accept(token, wrong.cookies),
      accept(token, client.cookies),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 409, 200]);
    expect(responses[1]!.body.error.code).toBe('INVITATION_INVALID');
    expect(
      await f.database.clientLeadLink.count({
        where: { leadId: lead.id, clientId: client.id },
      }),
    ).toBe(1);
    expect((await send(lead.id)).body.error.code).toBe('CLIENT_ALREADY_LINKED');
    expect(
      (await f.staff('delete', lead.id, 'client-link', 'agent')).status,
    ).toBe(403);
    await f.database.lead.update({
      where: { id: lead.id },
      data: { assignedAgentId: f.ids.other!, version: { increment: 1 } },
    });
    expect((await accept(token, client.cookies)).body).toEqual({
      linked: true,
    });
    expect(
      (await f.staff('delete', lead.id, 'client-link', 'admin')).status,
    ).toBe(204);
    const original = token;
    expect((await accept(original, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    expect((await send(lead.id, 'admin', 2)).status).toBe(201);
    expect((await accept(token, client.cookies)).status).toBe(200);
    expect((await accept(original, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
  } finally {
    delivery.mockRestore();
  }
});

it('retains a working invite on failed mail, supersedes only on activation and rejects revoked or stale tokens', async () => {
  const client = await f.client(),
    lead = await f.create({ email: client.email }, 'agent');
  const tokens: string[] = [];
  const delivery = vi
    .spyOn(f.portalRuntime!, 'sendInvitation')
    .mockImplementation(async (_email, token) => {
      tokens.push(token);
    });
  try {
    const first = await send(lead.id, 'agent');
    delivery.mockImplementationOnce(async (_email, token) => {
      tokens.push(token);
      throw new Error('provider details ' + token);
    });
    const failed = await send(lead.id);
    expect(failed.status).toBe(503);
    expect(JSON.stringify(failed.body)).not.toContain(tokens[1]);
    expect((await status(lead.id)).body.pendingInvitation.id).toBe(
      first.body.invitationId,
    );
    expect((await accept(tokens[1]!, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    const replacement = await send(lead.id);
    expect((await accept(tokens[0]!, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    const otherLead = await f.create({ email: client.email });
    expect(
      (
        await f.staff(
          'delete',
          otherLead.id,
          'client-invitations/' + replacement.body.invitationId,
        )
      ).status,
    ).toBe(204);
    expect((await status(lead.id)).body.pendingInvitation.id).toBe(
      replacement.body.invitationId,
    );
    for (let i = 0; i < 2; i++)
      expect(
        (
          await f.staff(
            'delete',
            lead.id,
            'client-invitations/' + replacement.body.invitationId,
          )
        ).status,
      ).toBe(204);
    expect((await accept(tokens[2]!, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    const expired = await send(lead.id);
    await f.database.clientLeadInvitation.update({
      where: { id: expired.body.invitationId },
      data: { expiresAt: new Date(0) },
    });
    expect((await accept(tokens[3]!, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    expect((await send(lead.id, 'agent')).status).toBe(201);
    await f.database.user.update({
      where: { id: f.ids.agent! },
      data: { disabled: true },
    });
    expect((await status(lead.id)).body.pendingInvitation.valid).toBe(false);
    expect((await accept(tokens[4]!, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
  } finally {
    await f.database.user.update({
      where: { id: f.ids.agent! },
      data: { disabled: false },
    });
    delivery.mockRestore();
  }
});

it('rechecks context after SMTP and invalidates an in-flight candidate on unlink', async () => {
  const client = await f.client(),
    lead = await f.create({ email: client.email }, 'agent');
  let token = '';
  const delivery = vi
    .spyOn(f.portalRuntime!, 'sendInvitation')
    .mockImplementation(async (_email, raw) => {
      token = raw;
      await f.database.lead.update({
        where: { id: lead.id },
        data: { version: { increment: 1 }, email: 'corrected@invite.test' },
      });
    });
  try {
    expect((await send(lead.id, 'agent')).status).toBe(409);
    expect((await accept(token, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    delivery.mockImplementationOnce(async (_email, raw) => {
      token = raw;
      expect((await f.staff('delete', lead.id, 'client-link')).status).toBe(
        204,
      );
    });
    expect((await send(lead.id, 'admin', 2)).status).toBe(409);
    expect((await status(lead.id)).body.pendingInvitation).toBeNull();
  } finally {
    delivery.mockRestore();
  }
});

it('invalidates pending invites on lead version, recipient or current issuer assignment changes', async () => {
  const client = await f.client();
  const lead = await f.create({ email: client.email }, 'agent');
  let token = '';
  const delivery = vi
    .spyOn(f.portalRuntime!, 'sendInvitation')
    .mockImplementation(async (_email, raw) => {
      token = raw;
    });
  try {
    expect((await send(lead.id, 'agent')).status).toBe(201);
    await f.database.lead.update({
      where: { id: lead.id },
      data: { version: { increment: 1 } },
    });
    expect((await accept(token, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    expect((await send(lead.id, 'agent', 2)).status).toBe(201);
    await f.database.lead.update({
      where: { id: lead.id },
      data: { email: 'revised@portal.test' },
    });
    expect((await status(lead.id)).body.pendingInvitation.valid).toBe(false);
    expect((await accept(token, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    await f.database.lead.update({
      where: { id: lead.id },
      data: { email: client.email },
    });
    expect((await send(lead.id, 'agent', 2)).status).toBe(201);
    await f.database.lead.update({
      where: { id: lead.id },
      data: { assignedAgentId: f.ids.other! },
    });
    expect((await accept(token, client.cookies)).body.error.code).toBe(
      'INVITATION_INVALID',
    );
    expect((await status(lead.id, 'agent')).status).toBe(404);
    expect((await status(lead.id, 'other')).body.pendingInvitation.valid).toBe(
      false,
    );
  } finally {
    delivery.mockRestore();
  }
});
