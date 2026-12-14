import { readProducerConfig } from '../email/email.config.js';
import {
  createEnquiryEmailProducer,
  createLeadStaffEmailProducer,
} from './leads.emails.js';
import express, { type Express } from 'express';
import type { Env } from '../../config/env.js';
import type { StaffAuth } from '../auth/auth.js';
import { requireStaff } from '../auth/auth.middleware.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { Database } from '../../infrastructure/database/transaction.js';
import { createLeadController } from './leads.controller.js';
import { createLeadImportController } from './lead-import.controller.js';
import { createLeadImportService } from './lead-import.service.js';
import {
  parseImportJson,
  requireImportUtf8,
} from '../../shared/csv/import-middleware.js';
import {
  noStore,
  requireJsonContentType,
  requireTrustedOrigin,
} from '../../shared/http/middleware.js';
import { inquiryProtection } from './inquiry-limiter.js';
import {
  createLeadService,
  type ListPropertyMatches,
} from './leads.service.js';

export function mountLeads(
  app: Express,
  auth: StaffAuth,
  env: Env,
  database: Database,
  listPropertyMatches: ListPropertyMatches,
  notifications: NotificationService,
) {
  const emailConfig = readProducerConfig(env);
  const controller = createLeadController(
      createLeadService(
        database,
        notifications,
        emailConfig?.enquiryEnabled
          ? createEnquiryEmailProducer(emailConfig)
          : undefined,
        emailConfig?.staffEnabled
          ? createLeadStaffEmailProducer(emailConfig)
          : undefined,
        env.DOCUMENTS_ENABLED ? emailConfig : null,
      ),
      listPropertyMatches,
    ),
    staff = express.Router(),
    inquiries = express.Router(),
    agencyInquiries = express.Router();

  const origin = requireTrustedOrigin(env.APP_ORIGIN),
    parseJson = express.json({ limit: '16kb' }),
    live = requireStaff(auth),
    managers = requireStaff(auth, ['admin', 'manager']);
  const write = [live, origin, requireJsonContentType, parseJson];
  const protectInquiry = inquiryProtection(env);
  const imports = createLeadImportController(createLeadImportService(database));
  const importWrite = [
    managers,
    origin,
    requireJsonContentType,
    requireImportUtf8,
    parseImportJson,
  ];

  staff.use(noStore);
  staff.get('/', live, controller.list);
  staff.get('/assignment-candidates', managers, controller.candidates);
  staff.get('/export', live, controller.exportCsv);
  staff.get('/imports/template', managers, imports.template);
  staff.post('/imports/preview', ...importWrite, imports.preview);
  staff.post('/imports/commit', ...importWrite, imports.commit);
  staff.post('/duplicate-check', ...write, controller.duplicateCheck);
  staff.get('/:id', live, controller.detail);
  staff.get('/:id/activity', live, controller.activity);
  staff.get('/:id/property-matches', live, controller.propertyMatches);

  staff.post('/', ...write, controller.create);
  staff.patch('/:id', ...write, controller.patch);
  staff.patch(
    '/:id/assignment',
    managers,
    origin,
    requireJsonContentType,
    parseJson,
    controller.assignment,
  );
  staff.patch('/:id/stage', ...write, controller.stage);
  staff.patch('/:id/temperature', ...write, controller.temperature);
  staff.post('/:id/notes', ...write, controller.note);

  inquiries.use(noStore);
  inquiries.post(
    '/:propertyId/inquiries',
    origin,
    protectInquiry,
    requireJsonContentType,
    parseJson,
    controller.inquiry,
  );

  agencyInquiries.use(noStore);
  agencyInquiries.post(
    '/',
    origin,
    protectInquiry,
    requireJsonContentType,
    parseJson,
    controller.agencyInquiry,
  );

  app.use('/api/v1/staff/leads', staff);
  app.use('/api/v1/public/properties', inquiries);
  app.use('/api/v1/public/inquiries', agencyInquiries);
}
