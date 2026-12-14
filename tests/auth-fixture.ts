import { randomBytes, randomUUID } from 'node:crypto';
import { backfillLeadPhoneCanonical } from '../src/modules/leads/lead-phone-backfill.js';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase } from '../src/infrastructure/database/client.js';
import { createStaffAuth } from '../src/modules/auth/auth.js';
import { createStaffOperator } from '../src/modules/auth/staff-operator.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { preparePublicChatFixture } from './public-chat-fixture.js';
import { readNotificationTransportConfig } from '../src/modules/notifications/notifications.config.js';
import { startRedisNotificationTransport } from '../src/modules/notifications/notifications.redis-transport.js';
import { createLogger } from '../src/shared/logger.js';
import { createClientPortalRuntime } from '../src/modules/client-auth/client-auth.runtime.js';
import type { EmailSender } from '../src/modules/email/email.sender.js';

export const testSecret = 'test-only-secret-for-authentication-integration';

export async function authFixture(
  options: {
    documents?: boolean;
    publicChat?: boolean;
    email?: boolean;
    transactionalEmails?: boolean;
    notificationRedis?: boolean;
    clientPortal?: { sender: EmailSender };
  } = {},
) {
  const port = process.env.E2E_BACKEND_PORT;
  if (
    port !== undefined &&
    (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  )
    throw new Error('E2E_BACKEND_PORT must be a valid loopback port');
  const directory = await mkdtemp(join(tmpdir(), 'agency-auth-'));
  const chat = options.publicChat
    ? await preparePublicChatFixture(directory)
    : undefined;
  const env = parseEnv({
    NODE_ENV: 'test',
    DOCUMENTS_ENABLED: options.documents ? 'true' : 'false',
    DOCUMENTS_STORAGE_ROOT: join(directory, 'documents'),
    INQUIRY_RELAY_SECRET: process.env.INQUIRY_RELAY_SECRET,
    LOG_LEVEL: 'silent',
    ...(options.clientPortal
      ? {
          CLIENT_PORTAL_ENABLED: 'true',
          CLIENT_AUTH_SECRET: 'test-only-independent-client-portal-auth-secret',
          CLIENT_PORTAL_MAIL_MAX_PER_HOUR: '500',
          APP_ORIGIN: process.env.E2E_APP_ORIGIN ?? 'http://localhost:3100',
          BETTER_AUTH_URL: `${process.env.E2E_APP_ORIGIN ?? 'http://localhost:3100'}/api/v1/auth`,
          SMTP_HOST: '127.0.0.1',
          SMTP_PORT: '587',
          SMTP_SECURE: 'false',
          SMTP_FROM: 'agency@example.test',
          SMTP_REPLY_TO: 'help@example.test',
        }
      : {}),
    ...(options.notificationRedis
      ? {
          NOTIFICATION_SIGNAL_TRANSPORT: 'redis',
          REDIS_URL:
            process.env.EMAIL_TEST_REDIS_URL ?? 'redis://127.0.0.1:6379',
          NOTIFICATION_REDIS_CHANNEL: `notification-browser-${randomUUID()}`,
        }
      : {}),
    ...(options.email || options.transactionalEmails
      ? {
          EMAIL_ENQUIRY_NOTIFICATIONS_ENABLED: 'true',
          EMAIL_PAYLOAD_KEYS: JSON.stringify({
            fixture: randomBytes(32).toString('base64'),
          }),
          EMAIL_PAYLOAD_ACTIVE_KEY_ID: 'fixture',
          SMTP_REPLY_TO: 'help@example.test',
          ...(options.transactionalEmails
            ? {
                EMAIL_STAFF_NOTIFICATIONS_ENABLED: 'true',
                EMAIL_CUSTOMER_VIEWING_NOTIFICATIONS_ENABLED: 'true',
                EMAIL_CUSTOMER_VIEWING_ACTIVATED_AT: new Date(
                  Date.now() - 60_000,
                ).toISOString(),
              }
            : {}),
        }
      : {}),
    BETTER_AUTH_SECRET: testSecret,
    DATABASE_URL: `file:${join(directory, 'auth.db')}`,
    STORAGE_ROOT: join(directory, 'media'),
    ...chat?.env,
    ...((chat || options.email || options.transactionalEmails) &&
    process.env.E2E_APP_ORIGIN
      ? {
          APP_ORIGIN: process.env.E2E_APP_ORIGIN,
          BETTER_AUTH_URL: `${process.env.E2E_APP_ORIGIN}/api/v1/auth`,
        }
      : {}),
    ...(port === undefined
      ? {}
      : { PORT: port, PUBLIC_ORIGIN: `http://127.0.0.1:${port}` }),
  });
  const database = await createDatabase(env.DATABASE_URL);
  const migrations = new URL('../prisma/migrations/', import.meta.url);

  for (const name of (await readdir(migrations, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()) {
    const migration = await readFile(
      new URL(`${name}/migration.sql`, migrations),
      'utf8',
    );

    for (const statement of migration
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean))
      await database.$executeRawUnsafe(statement);
  }

  await backfillLeadPhoneCanonical(database);
  const auth = createStaffAuth(env, database);
  const portalRuntime = options.clientPortal
    ? createClientPortalRuntime(env, database, options.clientPortal.sender)
    : undefined;
  const config = readNotificationTransportConfig({
    NOTIFICATION_SIGNAL_TRANSPORT: env.NOTIFICATION_SIGNAL_TRANSPORT,
    NOTIFICATION_REDIS_CHANNEL: env.NOTIFICATION_REDIS_CHANNEL,
    REDIS_URL: env.REDIS_URL,
  });
  const notificationRuntime =
    config.mode === 'redis'
      ? await startRedisNotificationTransport(config, createLogger('silent'))
      : undefined;
  const app = createApp(
    env,
    auth,
    database,
    undefined,
    undefined,
    chat?.fetch,
    notificationRuntime
      ? { transport: notificationRuntime.transport }
      : undefined,
    portalRuntime,
    options.documents ? async () => true : undefined,
  );

  return {
    directory,
    env,
    database,
    auth,
    portalRuntime,
    operator: createStaffOperator(auth, database),
    app,

    async close() {
      app.closeNotificationStreams();
      portalRuntime?.close();
      await notificationRuntime?.close();
      await database.$disconnect();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
