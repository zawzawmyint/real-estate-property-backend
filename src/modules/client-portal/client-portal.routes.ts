import express, { type Express, type RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import type { Database } from '../../infrastructure/database/transaction.js';
import type { Storage } from '../../infrastructure/storage/storage.js';
import { AppError } from '../../shared/errors/app-error.js';
import {
  noStore,
  requireTrustedOrigin,
  requireJsonContentType,
} from '../../shared/http/middleware.js';
import type { StaffAuth } from '../auth/auth.js';
import { requireStaff } from '../auth/auth.middleware.js';
import type { ClientPortalRuntime } from '../client-auth/client-auth.runtime.js';
import { createClientPortalService } from './client-portal.service.js';
import { createInvitationService } from './client-invitations.service.js';
import { createPortalController } from './client-portal.controller.js';

const requireNoBody: RequestHandler = (req, _res, next) => {
  if (
    req.headers['transfer-encoding'] ||
    Number(req.headers['content-length'] ?? 0) !== 0
  )
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'This request does not accept a body',
    );
  next();
};
const requireNoQuery: RequestHandler = (req, _res, next) => {
  if (Object.keys(req.query).length)
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'This request does not accept query parameters',
    );
  next();
};

export function mountClientPortal(
  app: Express,
  auth: StaffAuth,
  env: Env,
  database: Database,
  runtime: ClientPortalRuntime,
  storage: Storage,
) {
  const controller = createPortalController(
    createClientPortalService(database, storage),
    createInvitationService(database, runtime),
  );
  const trusted = requireTrustedOrigin(env.APP_ORIGIN);
  const json = [
    requireNoQuery,
    requireJsonContentType,
    express.json({ limit: '16kb' }),
  ];
  const empty = [requireNoQuery, requireNoBody];
  const client = express.Router();
  client.use(noStore, runtime.requireClient(auth));
  client.get('/saved-properties/state', ...empty, controller.savedIds);
  client.get('/saved-properties', controller.listSaved);
  client.get('/viewings', controller.viewings);
  client.put(
    '/saved-properties/:propertyId',
    trusted,
    ...empty,
    controller.save,
  );
  client.delete(
    '/saved-properties/:propertyId',
    trusted,
    ...empty,
    controller.remove,
  );
  client.post('/invitations/accept', trusted, ...json, controller.accept);
  app.use('/api/v1/client', client);

  const staff = express.Router({ mergeParams: true });
  const live = [noStore, requireStaff(auth)];
  staff.get('/client-portal', ...live, ...empty, controller.status);
  staff.post(
    '/client-invitations',
    ...live,
    trusted,
    ...json,
    controller.issue,
  );
  staff.delete(
    '/client-invitations/:invitationId',
    ...live,
    trusted,
    ...empty,
    controller.revoke,
  );
  staff.delete(
    '/client-link',
    noStore,
    requireStaff(auth, ['admin', 'manager']),
    trusted,
    ...empty,
    controller.unlink,
  );
  app.use('/api/v1/staff/leads/:leadId', staff);
}
