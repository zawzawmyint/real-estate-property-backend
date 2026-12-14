import express, { type Express, type RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import type { Database } from '../../infrastructure/database/transaction.js';
import {
  noStore,
  requireTrustedOrigin,
  requireJsonContentType,
} from '../../shared/http/middleware.js';
import type { StaffAuth } from '../auth/auth.js';
import { requireStaff } from '../auth/auth.middleware.js';
import type { ClientPortalRuntime } from '../client-auth/client-auth.runtime.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import { readProducerConfig } from '../email/email.config.js';
import { createDocuments } from './documents.service.js';
import { documentController } from './documents.controller.js';
import { createDocumentStorage } from './storage.js';
import { createLogger } from '../../shared/logger.js';

export function mountDocuments(
  app: Express,
  auth: StaffAuth,
  env: Env,
  database: Database,
  runtime: ClientPortalRuntime,
  notifications: NotificationService,
  testScan?: (path: string) => Promise<boolean>,
) {
  const storage = createDocumentStorage(
    env,
    testScan ? { scan: testScan } : {},
  );
  void storage
    .recover(
      async (key) =>
        !!(await database.documentFile.findUnique({
          where: { key },
          select: { id: true },
        })),
    )
    .catch(() => createLogger(env.LOG_LEVEL).error('Document recovery failed'));
  const controller = documentController(
    createDocuments(database, notifications, readProducerConfig(env)),
    storage,
  );
  const trusted = requireTrustedOrigin(env.APP_ORIGIN);
  const json = [requireJsonContentType, express.json({ limit: '16kb' })];
  const client = express.Router();
  const staff = express.Router({ mergeParams: true });
  client.use(noStore, runtime.requireClient(auth), controller.identify(false));
  staff.use(noStore, requireStaff(auth), controller.identify(true));
  for (const router of [client, staff]) {
    const collection = router === client ? 'library' : 'records';
    for (const kind of [
      collection,
      'requests',
      ...(router === client ? ['shared'] : []),
    ]) {
      router.get('/' + kind, controller.list(kind));
      router.get('/' + kind + '/:id/files/:fileId', controller.file(kind));
    }
    router.post('/' + collection, trusted, controller.write(collection));
    router.post(
      '/' + collection + '/:id/versions',
      trusted,
      controller.write('replace'),
    );
  }
  const reuseOnly: RequestHandler = (req, _res, next) =>
    req.is('application/json') ? next() : next('route');
  client.post(
    '/requests/:id/submit',
    trusted,
    reuseOnly,
    ...json,
    controller.write('reuse'),
  );
  client.post('/requests/:id/submit', trusted, controller.write('submit'));
  client.delete('/grants/:id', trusted, controller.write('revoke'));
  staff.post('/requests', trusted, ...json, controller.write('request'));
  staff.post(
    '/requests/:id/submission',
    trusted,
    controller.write('submission'),
  );
  for (const action of ['review', 'cancel', 'remind'] as const)
    staff.post(
      '/requests/:id/' + action,
      trusted,
      ...json,
      controller.write(action),
    );
  staff.post(
    '/records/:id/shares',
    trusted,
    ...json,
    controller.write('share'),
  );
  staff.delete('/shares/:id', trusted, controller.write('withdraw'));
  app.use('/api/v1/client/documents', client);
  app.use('/api/v1/staff/leads/:leadId/documents', staff);
}
