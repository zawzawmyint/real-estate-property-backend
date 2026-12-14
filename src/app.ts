import { mountDocuments } from './modules/documents/documents.routes.js';
import { mountClientAuth } from './modules/client-auth/client-auth.routes.js';
import type { ClientPortalRuntime } from './modules/client-auth/client-auth.runtime.js';
import { mountClientPortal } from './modules/client-portal/client-portal.routes.js';
import { mountAuditLog } from './modules/audit-log/audit-log.routes.js';
import { mountDealCommissions } from './modules/deal-commissions/deal-commissions.routes.js';
import { mountDashboard } from './modules/dashboard/dashboard.routes.js';
import { mountAgentPerformance } from './modules/reports/agent-performance/agent-performance.routes.js';
import { mountTasks } from './modules/tasks/tasks.routes.js';
import { mountViewings } from './modules/viewings/viewings.routes.js';
import { mountLeads } from './modules/leads/leads.routes.js';
import express from 'express';
import { mountAuth } from './modules/auth/auth.routes.js';
import type { StaffAuth } from './modules/auth/auth.js';
import helmet from 'helmet';
import type { Env } from './config/env.js';
import {
  LocalStorage,
  StorageKeyError,
} from './infrastructure/storage/local-storage.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './middleware/not-found.js';
import { requestId } from './middleware/request-id.js';
import { healthRouter } from './modules/health/health.routes.js';
import { AppError } from './shared/errors/app-error.js';
import { createLogger } from './shared/logger.js';
import { mountProperties } from './modules/properties/properties.routes.js';
import type { Database } from './infrastructure/database/transaction.js';
import type { Storage } from './infrastructure/storage/storage.js';
import { mountAgency } from './modules/agency/agency.routes.js';
import { createPropertyService } from './modules/properties/properties.service.js';
import { mountPublicChat } from './modules/public-chat/public-chat.routes.js';
import { configurePublicChat } from './modules/public-chat/public-chat.runtime.js';
import { mountNotifications } from './modules/notifications/notifications.routes.js';
import { createNotificationService } from './modules/notifications/notifications.service.js';
import { createNotificationStreams } from './modules/notifications/notifications.stream.js';
import {
  createInProcessNotificationTransport,
  type NotificationSignalTransport,
} from './modules/notifications/notifications.transport.js';

type NotificationOptions = {
  transport?: NotificationSignalTransport;
  heartbeatMs?: number;
};

export function createApp(
  env: Env,
  auth: StaffAuth,
  database: Database,
  propertyStorage?: Storage,
  readAgencyCatalog?: () => unknown,
  fetchPublicChat?: typeof fetch,
  notificationOptions?: NotificationOptions,
  portalRuntime?: ClientPortalRuntime,
  testScan?: (path: string) => Promise<boolean>,
) {
  const app = express();
  const logger = createLogger(env.LOG_LEVEL);
  const storage = new LocalStorage(env.STORAGE_ROOT, env.PUBLIC_ORIGIN);
  const properties = createPropertyService(
    database,
    propertyStorage ?? storage,
    logger,
  );
  const transport =
    notificationOptions?.transport ?? createInProcessNotificationTransport();
  const notifications = createNotificationService(database, transport, logger);
  const streams = createNotificationStreams(
    notifications,
    transport,
    logger,
    notificationOptions?.heartbeatMs,
  );

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use((req, res, next) => {
    const start = performance.now();

    res.on('finish', () =>
      logger.info(
        {
          requestId: res.locals.requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        'HTTP request',
      ),
    );
    next();
  });

  app.get('/api/v1/public/client-portal', (_req, res) => {
    res
      .set('Cache-Control', 'no-store')
      .json({ enabled: env.CLIENT_PORTAL_ENABLED && Boolean(portalRuntime) });
  });
  app.get('/api/v1/public/documents', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({
      enabled: !!(
        env.DOCUMENTS_ENABLED &&
        env.CLIENT_PORTAL_ENABLED &&
        portalRuntime
      ),
    });
  });
  if (env.CLIENT_PORTAL_ENABLED && portalRuntime) {
    if (env.DOCUMENTS_ENABLED)
      mountDocuments(
        app,
        auth,
        env,
        database,
        portalRuntime,
        notifications,
        testScan,
      );
    mountClientAuth(app, env, portalRuntime);
    mountClientPortal(
      app,
      auth,
      env,
      database,
      portalRuntime,
      propertyStorage ?? storage,
    );
  }
  mountAuth(app, auth, env);
  mountLeads(
    app,
    auth,
    env,
    database,
    properties.listPropertyMatches,
    notifications,
  );
  mountViewings(app, auth, env, database, notifications);
  mountTasks(app, auth, env, database, notifications);
  mountNotifications(app, auth, env, notifications, streams);
  mountDashboard(app, auth, database);
  mountAuditLog(app, auth, database);
  mountDealCommissions(app, auth, env, database);
  mountAgentPerformance(app, auth, database);
  mountAgency(app, readAgencyCatalog);
  mountProperties(app, auth, env, properties);
  const chatReply = env.PUBLIC_CHAT_ENABLED
    ? configurePublicChat(
        env,
        logger,
        properties.searchForChat,
        fetchPublicChat,
      )
    : undefined;
  mountPublicChat(app, env, chatReply);

  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', healthRouter);

  app.get('/media/:key', async (req, res, next) => {
    let file: string;

    try {
      file = await storage.resolveFile(req.params.key);
    } catch (error) {
      if (
        error instanceof StorageKeyError ||
        (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      ) {
        throw new AppError(404, 'NOT_FOUND', 'Public image not found');
      }

      throw error;
    }

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(file, { dotfiles: 'deny' }, (error) => {
      if (error) next(error);
    });
  });

  app.use(notFound);
  app.use(errorHandler(logger));

  return Object.assign(app, {
    notifications,
    closeNotificationStreams: streams.closeAll,
  });
}
