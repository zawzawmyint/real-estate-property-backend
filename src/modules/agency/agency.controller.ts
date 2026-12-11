import type { Request, Response } from 'express';
import { editorialLanguage } from './agency-language.js';
import type { AgencyService } from './agency.service.js';

export function createAgencyController(service: AgencyService) {
  return {
    agency(req: Request, res: Response) {
      const language = editorialLanguage(req.get('Accept-Language'));
      const agency = service.agency(language);
      res.set('Content-Language', language).json(agency);
    },

    agents(req: Request, res: Response) {
      const language = editorialLanguage(req.get('Accept-Language'));
      const agents = service.agents(language);
      res.set('Content-Language', language).json(agents);
    },

    agent(req: Request, res: Response) {
      const language = editorialLanguage(req.get('Accept-Language'));
      const agent = service.agent(req.params.slug, language);
      res.set('Content-Language', language).json(agent);
    },
  };
}
