import type { Request, Response } from 'express';
import type { Actor } from '../leads/leads.repository.js';
import type { createClientPortalService } from './client-portal.service.js';
import type { createInvitationService } from './client-invitations.service.js';
import { PortalRateLimit } from '../client-auth/client-auth.limits.js';
import {
  acceptSchema,
  idSchema,
  issueSchema,
  pageSchema,
  parse,
  viewingSchema,
} from './client-portal.schema.js';

const clientId = (res: Response) => (res.locals.client as { id: string }).id;
const staff = (res: Response) => res.locals.staff as Actor;
const leadId = (req: Request) => parse(idSchema, req.params.leadId);
const propertyId = (req: Request) => parse(idSchema, req.params.propertyId);

export function createPortalController(
  portal: ReturnType<typeof createClientPortalService>,
  invitations: ReturnType<typeof createInvitationService>,
) {
  return {
    async savedIds(_req: Request, res: Response) {
      res.json(await portal.savedIds(clientId(res)));
    },

    async listSaved(req: Request, res: Response) {
      res.json(
        await portal.listSaved(clientId(res), parse(pageSchema, req.query)),
      );
    },

    async save(req: Request, res: Response) {
      res.json(await portal.save(clientId(res), propertyId(req)));
    },

    async remove(req: Request, res: Response) {
      await portal.remove(clientId(res), propertyId(req));
      res.sendStatus(204);
    },

    async viewings(req: Request, res: Response) {
      res.json(
        await portal.viewings(clientId(res), parse(viewingSchema, req.query)),
      );
    },

    async status(req: Request, res: Response) {
      res.json(await invitations.status(staff(res), leadId(req)));
    },

    async issue(req: Request, res: Response) {
      const { expectedVersion } = parse(issueSchema, req.body);
      try {
        res
          .status(201)
          .json(
            await invitations.issue(staff(res), leadId(req), expectedVersion),
          );
      } catch (error) {
        if (error instanceof PortalRateLimit)
          res.set('Retry-After', String(error.retryAfter));
        throw error;
      }
    },

    async accept(req: Request, res: Response) {
      const { token } = parse(acceptSchema, req.body);
      res.json(await invitations.accept(clientId(res), token));
    },

    async revoke(req: Request, res: Response) {
      await invitations.revoke(
        staff(res),
        leadId(req),
        parse(idSchema, req.params.invitationId),
      );
      res.sendStatus(204);
    },

    async unlink(req: Request, res: Response) {
      await invitations.unlink(staff(res), leadId(req));
      res.sendStatus(204);
    },
  };
}
