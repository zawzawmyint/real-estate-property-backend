import type { Request, Response } from 'express';
import type { Actor } from '../leads/leads.repository.js';
import type { EntryKind } from './deal-commissions.repository.js';
import {
  createSchema,
  entrySchema,
  parse,
  parseId,
  parseQuery,
  replacementSchema,
  updateSchema,
  voidSchema,
} from './deal-commissions.schema.js';
import type { DealService } from './deal-commissions.service.js';

const actor = (res: Response) => res.locals.staff as Actor;

export function createDealController(service: DealService) {
  return {
    async list(req: Request, res: Response) {
      res.json(await service.list(actor(res), parseQuery(req.originalUrl)));
    },

    async detail(req: Request, res: Response) {
      res.json(await service.detail(actor(res), parseId(req.params.id)));
    },

    async byLead(req: Request, res: Response) {
      res.json(await service.byLead(actor(res), parseId(req.params.leadId)));
    },

    async create(req: Request, res: Response) {
      res
        .status(201)
        .json(await service.create(actor(res), parse(createSchema, req.body)));
    },

    async updateTerms(req: Request, res: Response) {
      res.json(
        await service.updateTerms(
          actor(res),
          parseId(req.params.id),
          parse(updateSchema, req.body),
        ),
      );
    },

    recordEntry(kind: EntryKind) {
      return async (req: Request, res: Response) => {
        res
          .status(201)
          .json(
            await service.recordEntry(
              actor(res),
              parseId(req.params.id),
              kind,
              parse(entrySchema, req.body),
            ),
          );
      };
    },

    async voidEntry(req: Request, res: Response) {
      res.json(
        await service.voidEntry(
          actor(res),
          parseId(req.params.id),
          parseId(req.params.entryId),
          parse(voidSchema, req.body),
        ),
      );
    },

    async voidDeal(req: Request, res: Response) {
      res.json(
        await service.voidDeal(
          actor(res),
          parseId(req.params.id),
          parse(voidSchema, req.body),
        ),
      );
    },

    async replaceDeal(req: Request, res: Response) {
      res
        .status(201)
        .json(
          await service.replaceDeal(
            actor(res),
            parseId(req.params.id),
            parse(replacementSchema, req.body),
          ),
        );
    },
  };
}
