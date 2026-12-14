import type { StaffAuth } from '../auth/auth.js';
import { createHash } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import type { Database } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import { createPortalMail } from './client-auth.mail.js';
import { readSmtpConfig } from '../email/email.config.js';
import { createEmailSender, type EmailSender } from '../email/email.sender.js';
import { createPortalLimits } from './client-auth.limits.js';

export const clientAuthPath = '/api/v1/client-auth';

// A request-local comparison value. Only Better Auth reads and verifies the password.
const credentialMarker = (storedHash: string | null | undefined) =>
  storedHash ? createHash('sha256').update(storedHash).digest('hex') : null;

export function createClientPortalRuntime(
  env: Env,
  database: Database,
  injectedSender?: EmailSender,
) {
  if (!env.CLIENT_PORTAL_ENABLED || !env.CLIENT_AUTH_SECRET)
    throw new Error('Client portal authentication is disabled');

  const sender = injectedSender ?? createEmailSender(readSmtpConfig(env));
  const limits = createPortalLimits(
    Number(env.CLIENT_PORTAL_MAIL_MAX_PER_HOUR),
  );
  const mail = createPortalMail(env, sender, limits);
  const secure = env.NODE_ENV === 'production';
  const auth = betterAuth({
    appName: 'Client Portal',
    baseURL: env.APP_ORIGIN + clientAuthPath,
    basePath: clientAuthPath,
    secret: env.CLIENT_AUTH_SECRET,
    secrets: [{ version: 1, value: env.CLIENT_AUTH_SECRET }],
    database: prismaAdapter(database, {
      provider: 'sqlite',
      transaction: true,
    }),
    trustedOrigins: [env.APP_ORIGIN],
    user: { modelName: 'clientUser', changeEmail: { enabled: false } },
    account: { modelName: 'clientAccount', accountLinking: { enabled: false } },
    verification: {
      modelName: 'clientVerification',
      storeIdentifier: 'hashed',
    },
    session: {
      modelName: 'clientSession',
      expiresIn: 28_800,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (
          ctx.path !== '/sign-in/email' ||
          typeof ctx.body?.email !== 'string'
        )
          return;
        const account = await database.clientAccount.findFirst({
          where: {
            providerId: 'credential',
            user: { email: ctx.body.email.toLowerCase() },
          },
          select: { password: true },
        });
        return {
          context: {
            clientCredentialMarker: credentialMarker(account?.password),
          },
        };
      }),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => ({
            data: {
              ...session,
              expiresAt: new Date(
                Math.min(session.expiresAt.getTime(), Date.now() + 28_800_000),
              ),
            },
          }),
          after: async (session, ctx) => {
            // The reset transaction changes the salted credential hash and deletes
            // sessions. Recheck after insertion, before the native handler releases
            // the token. A later reset necessarily deletes this already-inserted row.
            const account = await database.clientAccount.findUnique({
              where: {
                providerId_accountId: {
                  providerId: 'credential',
                  accountId: session.userId,
                },
              },
              select: { password: true },
            });
            const marker = (ctx as { clientCredentialMarker?: string } | null)
              ?.clientCredentialMarker;
            if (marker && marker === credentialMarker(account?.password))
              return;
            await database.clientSession.deleteMany({
              where: { id: session.id },
            });
            throw new APIError('UNAUTHORIZED', {
              code: 'INVALID_EMAIL_OR_PASSWORD',
              message: 'Invalid email or password',
            });
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: async ({ user, token }) =>
        mail.sendAccountMail(user.email, token, 'reset-password'),
    },
    emailVerification: {
      expiresIn: 3600,
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) =>
        mail.sendAccountMail(user.email, token, 'verify-email'),
    },
    advanced: {
      cookiePrefix: secure ? '__Host-agency.client' : 'agency.client',
      useSecureCookies: false,
      defaultCookieAttributes: {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/',
      },
      cookies: {
        session_token: {
          name: secure
            ? '__Host-agency.client.session'
            : 'agency.client.session',
        },
      },
    },
    rateLimit: { enabled: false },
    logger: { disabled: true },
  });

  function requireClient(staffAuth: StaffAuth): RequestHandler {
    return async (req, res, next) => {
      const headers = fromNodeHeaders(req.headers);
      const query = { disableCookieCache: true, disableRefresh: true };
      const session = await auth.api.getSession({ headers, query });
      if (!session) {
        if (
          /(?:^|;\s*)(?:__Host-)?agency\.session=/.test(
            req.headers.cookie ?? '',
          ) &&
          (await staffAuth.api.getSession({ headers, query }))
        )
          throw new AppError(403, 'FORBIDDEN', 'A client account is required');
        throw new AppError(401, 'UNAUTHENTICATED', 'Client sign-in required');
      }
      if (!session.user.emailVerified)
        throw new AppError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Verify your email first',
        );
      const { id, email, name } = session.user;
      res.locals.client = { id, email, name, sessionId: session.session.id };
      next();
    };
  }
  return {
    auth,
    requireClient,
    limits,
    sendInvitation: mail.sendInvitation,
    close: () => sender.close(),
  };
}

export type ClientPortalRuntime = ReturnType<typeof createClientPortalRuntime>;
