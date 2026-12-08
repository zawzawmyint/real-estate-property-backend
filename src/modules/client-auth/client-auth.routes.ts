import { AppError } from '../../shared/errors/app-error.js';
import { inquiryRelayIdentity } from '../../shared/http/inquiry-relay.js';
import express, { type Express } from 'express';
import { setResponse } from 'better-call/node';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { normalizeEmail } from '../auth/auth.js';
import {
  clientAuthPath,
  type ClientPortalRuntime,
} from './client-auth.runtime.js';
import { PortalRateLimit } from './client-auth.limits.js';

export function mountClientAuth(
  app: Express,
  env: Env,
  runtime: ClientPortalRuntime,
) {
  const email = z.string().transform(normalizeEmail).pipe(z.email().max(254));
  const password = z.string().min(12).max(128);
  const token = z.string().min(1).max(4096);
  const verificationCallback = z
    .literal(env.APP_ORIGIN + '/portal/verify-email')
    .optional();
  const schemas = new Map<string, z.ZodType>([
    [
      '/sign-up/email',
      z.strictObject({
        name: z.string().trim().min(1).max(120),
        email,
        password,
        callbackURL: verificationCallback,
      }),
    ],
    [
      '/sign-in/email',
      z.strictObject({ email, password, rememberMe: z.boolean().optional() }),
    ],
    [
      '/send-verification-email',
      z.strictObject({ email, callbackURL: verificationCallback }),
    ],
    [
      '/request-password-reset',
      z.strictObject({
        email,
        redirectTo: z
          .literal(env.APP_ORIGIN + '/portal/reset-password')
          .optional(),
      }),
    ],
    ['/reset-password', z.strictObject({ newPassword: password, token })],
    ['/sign-out', z.strictObject({})],
  ]);
  const verifyQuery = z.strictObject({
    token,
    callbackURL: verificationCallback,
  });
  const json = express.json({ limit: 16 * 1024, inflate: false });

  app.use(clientAuthPath, (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    if (
      req.method === 'GET' &&
      ['/get-session', '/verify-email'].includes(req.path)
    ) {
      next();
      return;
    }
    if (req.method !== 'POST' || !schemas.has(req.path)) {
      res
        .status(404)
        .json({ code: 'NOT_FOUND', message: 'Auth route not found' });
      return;
    }
    if (req.get('origin') !== env.APP_ORIGIN) {
      res
        .status(403)
        .json({ code: 'INVALID_ORIGIN', message: 'Untrusted request origin' });
      return;
    }
    const bodyless =
      req.path === '/sign-out' &&
      !req.get('transfer-encoding') &&
      !Number(req.get('content-length'));
    if (!bodyless && !req.is('application/json')) {
      res
        .status(415)
        .json({ code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Expected JSON' });
      return;
    }
    json(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      const status =
        error && typeof error === 'object' && 'status' in error
          ? error.status
          : 400;
      if (status === 413)
        res.status(413).json({
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Auth request body is too large',
        });
      else
        res.status(400).json({
          code: 'INVALID_INPUT',
          message: 'Invalid auth request body',
        });
    });
  });

  app.use(clientAuthPath, async (req, res) => {
    const invalid = () =>
      res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'Invalid authentication input',
      });
    const headers = new Headers();
    const cookie = req.get('cookie');
    // Public mail requests are independent of the browser's current signed-in account.
    if (
      cookie &&
      ![
        '/send-verification-email',
        '/request-password-reset',
        '/sign-up/email',
      ].includes(req.path)
    )
      headers.set('cookie', cookie);

    const url = new URL(clientAuthPath + req.path, env.APP_ORIGIN);
    let body: string | undefined;
    if (req.method === 'POST') {
      const parsed = schemas.get(req.path)!.safeParse(req.body ?? {});
      if (!parsed.success || Object.keys(req.query).length) {
        invalid();
        return;
      }
      const data = parsed.data as Record<string, unknown>;
      try {
        if (typeof data.email === 'string') {
          if (req.path === '/sign-in/email' || req.path === '/sign-up/email')
            runtime.limits.credentials(
              inquiryRelayIdentity(req, env),
              data.email,
            );
          if (req.path !== '/sign-in/email')
            runtime.limits.mailRequest(
              data.email,
              req.path === '/request-password-reset' ? 'reset' : 'verification',
            );
        }
      } catch (error) {
        if (error instanceof AppError && !(error instanceof PortalRateLimit)) {
          res.status(error.status).json({
            code: error.code,
            message: 'Untrusted authentication relay',
          });
          return;
        }
        if (!(error instanceof PortalRateLimit)) throw error;
        res
          .set('Retry-After', String(error.retryAfter))
          .status(429)
          .json({ code: error.code, message: error.message });
        return;
      }
      headers.set('origin', env.APP_ORIGIN);
      headers.set('content-type', 'application/json');
      body = JSON.stringify(data);
    } else if (req.path === '/verify-email') {
      const query = verifyQuery.safeParse(req.query);
      if (!query.success) {
        invalid();
        return;
      }
      url.searchParams.set('token', query.data.token);
      if (query.data.callbackURL)
        url.searchParams.set('callbackURL', query.data.callbackURL);
    } else if (Object.keys(req.query).length) {
      invalid();
      return;
    }

    const response = await runtime.auth.handler(
      new Request(url, { method: req.method, headers, body: body ?? null }),
    );
    if (
      response.ok &&
      [
        '/sign-up/email',
        '/send-verification-email',
        '/request-password-reset',
      ].includes(req.path)
    ) {
      res.json({ status: true });
      return;
    }
    await setResponse(res, response);
  });
}
