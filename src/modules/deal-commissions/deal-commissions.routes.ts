import express, { type Express } from 'express';
import type { Env } from '../../config/env.js';
import type { Database } from '../../infrastructure/database/transaction.js';
import {
  noStore,
  requireJsonContentType,
  requireTrustedOrigin,
} from '../../shared/http/middleware.js';
import type { StaffAuth } from '../auth/auth.js';
import { requireStaff } from '../auth/auth.middleware.js';
import { createDealController } from './deal-commissions.controller.js';
import { createDealService } from './deal-commissions.service.js';

export function mountDealCommissions(
  app: Express,
  auth: StaffAuth,
  env: Env,
  database: Database,
) {
  const router = express.Router();
  const controller = createDealController(createDealService(database));
  const staff = requireStaff(auth);
  const manager = requireStaff(auth, ['admin', 'manager']);
  const write = [
    manager,
    requireTrustedOrigin(env.APP_ORIGIN),
    requireJsonContentType,
    express.json({ limit: '16kb' }),
  ];

  router.use(noStore);
  router.get('/', staff, controller.list);
  router.get('/by-lead/:leadId', manager, controller.byLead);
  router.get('/:id', staff, controller.detail);

  router.post('/', ...write, controller.create);
  router.patch('/:id', ...write, controller.updateTerms);
  router.post('/:id/receipts', ...write, controller.recordEntry('receipt'));
  router.post('/:id/payouts', ...write, controller.recordEntry('payout'));
  router.post('/:id/entries/:entryId/void', ...write, controller.voidEntry);
  router.post('/:id/void', ...write, controller.voidDeal);
  router.post('/:id/replacement', ...write, controller.replaceDeal);

  app.use('/api/v1/staff/deals', router);
}
