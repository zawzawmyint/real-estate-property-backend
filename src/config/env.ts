import {
  readProducerConfig,
  readSmtpConfig,
} from '../modules/email/email.config.js';
import { readNotificationTransportConfig } from '../modules/notifications/notifications.config.js';
import { resolve } from 'node:path';
import { z } from 'zod';

const origin = z.url().refine((value) => {
  const url = URL.parse(value);

  return (
    url !== null &&
    ['http:', 'https:'].includes(url.protocol) &&
    url.origin === value &&
    !url.username &&
    !url.password
  );
}, 'Must be an exact HTTP(S) origin without path or credentials');
const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4311),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .regex(/^file:.+$/, 'Must be a SQLite file: URL')
      .default('file:./var/data/development.db'),
    STORAGE_ROOT: z.string().min(1).default('./var/uploads'),
    DOCUMENTS_ENABLED: z.stringbool().default(false),
    DOCUMENTS_STORAGE_ROOT: z.string().trim().optional(),
    DOCUMENTS_CLAMSCAN_PATH: z.string().trim().optional(),
    DOCUMENTS_QPDF_PATH: z.string().trim().optional(),
    PUBLIC_ORIGIN: z
      .url()
      .refine((value) => {
        const url = URL.parse(value);

        return (
          url !== null &&
          ['http:', 'https:'].includes(url.protocol) &&
          url.pathname === '/' &&
          !url.search &&
          !url.hash &&
          !url.username &&
          !url.password
        );
      }, 'Must be an HTTP(S) origin without path or credentials')
      .default('http://localhost:4311'),
    APP_ORIGIN: origin.default('http://localhost:3100'),
    BETTER_AUTH_URL: z.url().default('http://localhost:3100/api/v1/auth'),
    BETTER_AUTH_SECRET: z.string().min(32),
    CLIENT_PORTAL_ENABLED: z.stringbool().default(false),
    CLIENT_AUTH_SECRET: z.string().optional(),
    CLIENT_PORTAL_MAIL_MAX_PER_HOUR: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.string().optional(),
    SMTP_SECURE: z.string().optional(),
    SMTP_FROM: z.string().optional(),
    SMTP_USERNAME: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    INQUIRY_RELAY_SECRET: z.string().min(32).optional(),
    EMAIL_ENQUIRY_NOTIFICATIONS_ENABLED: z.stringbool().default(false),
    EMAIL_STAFF_NOTIFICATIONS_ENABLED: z.stringbool().default(false),
    EMAIL_CUSTOMER_VIEWING_NOTIFICATIONS_ENABLED: z.stringbool().default(false),
    EMAIL_DOCUMENT_NOTIFICATIONS_ENABLED: z.stringbool().default(false),
    EMAIL_CUSTOMER_VIEWING_ACTIVATED_AT: z.string().optional(),
    EMAIL_PAYLOAD_KEYS: z.string().optional(),
    EMAIL_PAYLOAD_ACTIVE_KEY_ID: z.string().optional(),
    EMAIL_BRAND_NAME: z.string().optional(),
    SMTP_REPLY_TO: z.string().optional(),
    NOTIFICATION_SIGNAL_TRANSPORT: z
      .enum(['memory', 'redis'])
      .default('memory'),
    NOTIFICATION_REDIS_CHANNEL: z.string().optional(),
    REDIS_URL: z.string().optional(),
    PUBLIC_CHAT_ENABLED: z.stringbool().default(false),
    OPENROUTER_API_KEY: z.string().trim().optional(),
    OPENROUTER_CHAT_MODEL: z
      .string()
      .trim()
      .min(1)
      .default('nvidia/nemotron-3.5-lightning:free'),
    OPENROUTER_EMBEDDING_MODEL: z
      .string()
      .trim()
      .min(1)
      .default('nvidia/nemotron-3-embed-1b:free'),
    PUBLIC_CHAT_INDEX_PATH: z
      .string()
      .min(1)
      .default('./var/public-chat/faq-index.json'),
    PUBLIC_CHAT_UPSTREAM_CALLS_PER_DAY: z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(45),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.INQUIRY_RELAY_SECRET)
      ctx.addIssue({
        code: 'custom',
        path: ['INQUIRY_RELAY_SECRET'],
        message:
          'Production inquiry capture requires a server-only relay secret',
      });
    if (env.BETTER_AUTH_URL !== `${env.APP_ORIGIN}/api/v1/auth`)
      ctx.addIssue({
        code: 'custom',
        path: ['BETTER_AUTH_URL'],
        message: 'Must equal APP_ORIGIN/api/v1/auth',
      });
    if (env.NODE_ENV === 'production' && !env.APP_ORIGIN.startsWith('https://'))
      ctx.addIssue({
        code: 'custom',
        path: ['APP_ORIGIN'],
        message: 'Production requires HTTPS',
      });
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(input: Record<string, string | undefined>): Env {
  const result = schema.safeParse(input);

  if (!result.success)
    throw new Error(
      `Invalid environment configuration: ${result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    );

  if (result.data.CLIENT_PORTAL_ENABLED) {
    const secret = result.data.CLIENT_AUTH_SECRET;
    const staffRotationSecrets = input.BETTER_AUTH_SECRETS?.split(',').map(
      (entry) => entry.slice(entry.indexOf(':') + 1).trim(),
    );
    if (
      !secret ||
      secret.trim().length < 32 ||
      secret === result.data.BETTER_AUTH_SECRET ||
      staffRotationSecrets?.includes(secret)
    )
      throw new Error('CLIENT_AUTH_SECRET must be independently configured');
    if (!input.APP_ORIGIN) throw new Error('Client portal requires APP_ORIGIN');
    const budget = Number(result.data.CLIENT_PORTAL_MAIL_MAX_PER_HOUR);
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > 100_000)
      throw new Error('Invalid CLIENT_PORTAL_MAIL_MAX_PER_HOUR');
    readSmtpConfig(result.data);
  }
  readProducerConfig(result.data);
  readNotificationTransportConfig(input);

  return {
    ...result.data,
    STORAGE_ROOT: resolve(result.data.STORAGE_ROOT),
    PUBLIC_CHAT_INDEX_PATH: resolve(result.data.PUBLIC_CHAT_INDEX_PATH),
  };
}
