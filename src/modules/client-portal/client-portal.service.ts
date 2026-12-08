import {
  serializedTransaction,
  type Database,
} from '../../infrastructure/database/transaction.js';
import type { Storage } from '../../infrastructure/storage/storage.js';
import { AppError } from '../../shared/errors/app-error.js';
import { propertyDto } from '../properties/properties.dto.js';
import { portalRepository as repo } from './client-portal.repository.js';
import type { Page, ViewingQuery } from './client-portal.schema.js';

const maximumSaves = 200;

export function createClientPortalService(
  database: Database,
  storage: Storage,
) {
  return {
    async savedIds(clientId: string) {
      const saves = await repo.savedIds(database, clientId, maximumSaves);
      return { propertyIds: saves.map(({ propertyId }) => propertyId) };
    },

    listSaved(clientId: string, query: Page) {
      return serializedTransaction(database, async (tx) => {
        const { total, rows, properties } = await repo.listSaved(
          tx,
          clientId,
          query,
        );
        const byId = new Map(properties.map((p) => [p.id, p]));
        const items = rows.map(({ propertyId, savedAt }) => {
          const property = byId.get(propertyId);
          return {
            propertyId,
            savedAt: savedAt.toISOString(),
            available: !!property,
            property: property ? propertyDto(property, storage) : null,
          };
        });
        return { ...query, total, items };
      });
    },

    save(clientId: string, propertyId: string) {
      return serializedTransaction(database, async (tx) => {
        // Reserve the SQLite writer before checking existence or counting the client's collection.
        await repo.lockClient(tx, clientId);
        if (!(await repo.saved(tx, clientId, propertyId))) {
          if (!(await repo.publicProperty(tx, propertyId)))
            throw new AppError(404, 'NOT_FOUND', 'Property not found');
          if ((await repo.countSaved(tx, clientId)) >= maximumSaves)
            throw new AppError(
              409,
              'SAVED_PROPERTY_LIMIT',
              'You can save up to 200 properties',
            );
          await repo.addSave(tx, clientId, propertyId);
        }
        return { propertyId, saved: true };
      });
    },

    remove(clientId: string, propertyId: string) {
      return serializedTransaction(database, (tx) =>
        repo.removeSave(tx, clientId, propertyId),
      );
    },

    viewings(clientId: string, query: ViewingQuery) {
      return serializedTransaction(database, async (tx) => {
        const { total, rows } = await repo.listViewings(
          tx,
          clientId,
          query,
          new Date(),
        );
        const items = rows.map((row) => ({
          id: row.id,
          property: {
            title: row.propertyTitleSnapshot,
            location: row.propertyLocationSnapshot,
            publicUrl:
              row.property.publishingState === 'published' &&
              row.property.availability === 'available'
                ? `/properties/${row.property.id}`
                : null,
          },
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
          status: row.status,
        }));
        return { page: query.page, pageSize: query.pageSize, total, items };
      });
    },
  };
}
