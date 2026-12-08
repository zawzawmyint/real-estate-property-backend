import { serializeExport, decimalHundredths } from '../../shared/csv/export.js';
import { createPropertyImportService } from './property-import.service.js';
import { requireCurrentStaff } from '../auth/staff-actor.js';
import { recordAuditChange } from '../audit-log/audit-log.events.js';
import type { Actor } from '../leads/leads.repository.js';
import {
  serializedTransaction,
  type Database,
  type Transaction,
} from '../../infrastructure/database/transaction.js';
import type { Logger } from 'pino';
import type { Storage } from '../../infrastructure/storage/storage.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { StaffRole } from '../auth/auth.js';
import { propertyDto } from './properties.dto.js';
import {
  createPropertyRepository,
  type PropertyRecord,
} from './properties.repository.js';
import {
  toData,
  type ChatPropertyFilters,
  type CreatePropertyInput,
  type PropertyMatchQuery,
  type PropertyInput,
  type PropertyQuery,
} from './properties.schema.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Property not found');
const conflict = (message: string) => new AppError(409, 'CONFLICT', message);

function canWrite(role: StaffRole) {
  if (role === 'agent') throw new AppError(403, 'FORBIDDEN', 'Access denied');
}

function editable(property: PropertyRecord) {
  if (property.publishingState === 'archived')
    throw conflict('Restore the archived property before editing');
}

function validState(property: PropertyRecord, publishing: boolean) {
  if (
    (property.availability === 'sold' && property.purpose !== 'sale') ||
    (property.availability === 'rented' && property.purpose !== 'rent')
  )
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Availability does not match purpose',
    );
  if (property.publishingState === 'published') {
    const fields = [
      'type',
      'description',
      'priceFils',
      'city',
      'community',
      'bedrooms',
      'bathrooms',
      'areaHundredths',
      'ownerName',
      'ownerPhone',
    ] as const;

    if (
      fields.some((key) => property[key] === null) ||
      property.photos.length < 1 ||
      (publishing && property.availability !== 'available')
    )
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Publishing requires complete property fields, photos and available status',
      );
  }
}

export function createPropertyService(
  database: Database,
  storage: Storage,
  logger: Logger,
) {
  const repository = createPropertyRepository(database);

  async function writer(identity: Actor, tx: Transaction, adminOnly = false) {
    const actor = await requireCurrentStaff(identity, tx);
    canWrite(actor.role);
    if (adminOnly && actor.role !== 'admin')
      throw new AppError(403, 'FORBIDDEN', 'Access denied');
    return actor;
  }

  async function locked(id: string, tx: Transaction) {
    await repository.lock(id, tx);

    const property = await repository.findInternal(id, tx);

    if (!property) throw notFound();

    return property;
  }

  async function cleanup(keys: string[], requestId: string) {
    for (const key of keys)
      try {
        await storage.delete(key);
      } catch {
        logger.error(
          { storageKey: key, requestId },
          'Public image cleanup failed; reconcile storage in a maintenance window',
        );
      }
  }

  return {
    imports: createPropertyImportService(database),
    async listPropertyMatches(query: PropertyMatchQuery, tx: Transaction) {
      const result = await repository.list(
        { ...query, sort: 'newest', pageSize: 10 },
        false,
        false,
        tx,
      );

      return {
        ...result,
        items: result.items.map((record) => propertyDto(record, storage)),
      };
    },

    async searchForChat(filters: ChatPropertyFilters) {
      const { items } = await repository.list(
        { ...filters, page: 1, pageSize: 3, sort: 'newest' },
        false,
        false,
      );

      return items.map((record) =>
        propertyDto(record as PropertyRecord, storage),
      );
    },

    async exportCsv(
      query: Omit<PropertyQuery, 'page' | 'pageSize'>,
      identity: Actor,
    ): Promise<string> {
      const result = await serializedTransaction(database, async (tx) => {
        const actor = await requireCurrentStaff(identity, tx);
        const privateOwner = actor.role !== 'agent';
        return {
          privateOwner,
          rows: await repository.exportRows(query, privateOwner, tx),
        };
      });
      const columns = [
        'property_id',
        'title',
        'purpose',
        'type',
        'price_aed',
        'city',
        'community',
        'bedrooms',
        'bathrooms',
        'area_sqft',
        'publishing_state',
        'availability',
        'featured',
        'is_demo',
        'created_at_utc',
        'updated_at_utc',
      ];
      if (result.privateOwner) columns.push('owner_name', 'owner_phone');
      return serializeExport(
        columns,
        result.rows.map((row) => ({
          ...row,
          price_aed: decimalHundredths(row.price_aed),
          area_sqft: decimalHundredths(row.area_sqft),
          featured: Boolean(row.featured),
          is_demo: Boolean(row.is_demo),
          created_at_utc: new Date(row.created_at_utc).toISOString(),
          updated_at_utc: new Date(row.updated_at_utc).toISOString(),
        })),
      );
    },

    async list(query: PropertyQuery, role?: StaffRole) {
      const result = await repository.list(
        query,
        role !== undefined,
        role !== undefined && role !== 'agent',
      );

      return {
        ...result,
        items: result.items.map((record) =>
          propertyDto(record as PropertyRecord, storage, role),
        ),
      };
    },

    async detail(id: string, role?: StaffRole) {
      const property = role
        ? await repository.findStaff(id, role !== 'agent')
        : await repository.findPublic(id);

      if (!property) throw notFound();

      return propertyDto(property, storage, role, true);
    },

    async create(input: CreatePropertyInput, identity: Actor) {
      return serializedTransaction(database, async (tx) => {
        const actor = await writer(identity, tx);
        const property = await repository.create(
          { ...toData(input), title: input.title, purpose: input.purpose },
          tx,
        );
        await recordAuditChange(tx, {
          actor,
          entityType: 'property',
          entityId: property.id,
          action: 'property.created',
          after: property,
        });
        return propertyDto(property, storage, actor.role);
      });
    },

    async patch(id: string, input: PropertyInput, identity: Actor) {
      return serializedTransaction(database, async (tx) => {
        const actor = await writer(identity, tx);
        const before = await locked(id, tx);

        if (
          before.publishingState === 'archived' &&
          (input.publishingState !== 'draft' || Object.keys(input).length !== 1)
        )
          throw conflict('Archived properties must be restored to draft first');

        const data = toData(input);
        const merged = { ...before, ...data };

        validState(
          merged,
          input.publishingState === 'published' &&
            before.publishingState !== 'published',
        );

        const property = await repository.update(id, data, tx);
        await recordAuditChange(tx, {
          actor,
          entityType: 'property',
          entityId: id,
          action: 'property.updated',
          before,
          after: property,
        });
        return propertyDto(property, storage, actor.role);
      });
    },

    async remove(id: string, identity: Actor, requestId: string) {
      const keys = await serializedTransaction(database, async (tx) => {
        const actor = await writer(identity, tx, true);
        const property = await locked(id, tx);

        if (property.publishingState !== 'archived')
          throw conflict('Archive the property before permanent deletion');

        if (await repository.findDealReference(id, tx))
          throw new AppError(
            409,
            'DEAL_REFERENCE_EXISTS',
            'Properties with deal history cannot be permanently deleted',
          );

        if (await repository.viewingCount(id, tx))
          throw conflict(
            'Properties with viewing history cannot be permanently deleted',
          );

        await repository.remove(id, tx);
        await recordAuditChange(tx, {
          actor,
          entityType: 'property',
          entityId: id,
          action: 'property.deleted',
          before: property,
        });

        return property.photos.map((photo) => photo.storageKey);
      });

      await cleanup(keys, requestId);
    },

    async assertUpload(id: string, identity: Actor) {
      const actor = await requireCurrentStaff(identity, database);
      canWrite(actor.role);
      const property = await repository.findInternal(id);
      if (!property) throw notFound();
      editable(property);
      if (property.photos.length >= 12)
        throw conflict('A property can have at most 12 photos');
    },

    async attachPhoto(
      id: string,
      image: { data: Buffer; width: number; height: number },
      identity: Actor,
      requestId: string,
    ) {
      const key = await storage.save(image.data, '.webp');
      let property: PropertyRecord;
      let role = identity.role;

      try {
        property = await serializedTransaction(database, async (tx) => {
          const actor = await writer(identity, tx);
          const before = await locked(id, tx);
          role = actor.role;

          editable(before);
          if (before.photos.length >= 12)
            throw conflict('A property can have at most 12 photos');

          await repository.addPhoto(
            id,
            {
              storageKey: key,
              width: image.width,
              height: image.height,
              position: before.photos.length,
            },
            tx,
          );

          const after = (await repository.findInternal(id, tx))!;
          await recordAuditChange(tx, {
            actor,
            entityType: 'property',
            entityId: id,
            label: after.title,
            action: 'property.photo_added',
            before: { photoIds: before.photos.map((photo) => photo.id) },
            after: { photoIds: after.photos.map((photo) => photo.id) },
          });
          return after;
        });
      } catch (error) {
        // A commit can succeed even when the client sees a rejection. Never
        // destroy a referenced file or guess when the database is unavailable.
        try {
          if (!(await repository.findPhotoReference(key)))
            await cleanup([key], requestId);
        } catch {
          logger.error(
            { storageKey: key, requestId },
            'Upload outcome unknown; retain public image for maintenance reconciliation',
          );
        }

        throw error;
      }

      return propertyDto(property, storage, role);
    },

    async orderPhotos(id: string, ids: string[], identity: Actor) {
      return serializedTransaction(database, async (tx) => {
        const actor = await writer(identity, tx);
        const before = await locked(id, tx);

        editable(before);
        if (
          ids.length !== before.photos.length ||
          new Set(ids).size !== ids.length ||
          ids.some(
            (photoId) => !before.photos.some((photo) => photo.id === photoId),
          )
        )
          throw conflict(
            'Photo order must contain the current complete photo set',
          );

        for (const [position, photoId] of ids.entries())
          await repository.setPosition(photoId, position, tx);

        const after = (await repository.findInternal(id, tx))!;
        await recordAuditChange(tx, {
          actor,
          entityType: 'property',
          entityId: id,
          label: after.title,
          action: 'property.photos_reordered',
          before: { photoIds: before.photos.map((photo) => photo.id) },
          after: { photoIds: after.photos.map((photo) => photo.id) },
        });
        return propertyDto(after, storage, actor.role);
      });
    },

    async removePhoto(
      id: string,
      photoId: string,
      identity: Actor,
      requestId: string,
    ) {
      const { property, key, role } = await serializedTransaction(
        database,
        async (tx) => {
          const actor = await writer(identity, tx);
          const before = await locked(id, tx);

          editable(before);

          const photo = before.photos.find((item) => item.id === photoId);

          if (!photo)
            throw new AppError(404, 'NOT_FOUND', 'Property photo not found');
          if (
            before.publishingState === 'published' &&
            before.photos.length === 1
          )
            throw conflict('Published properties must retain a photo');

          await repository.removePhoto(photoId, tx);

          const remaining = before.photos.filter((item) => item.id !== photoId);

          for (const [position, item] of remaining.entries())
            await repository.setPosition(item.id, position, tx);

          const after = (await repository.findInternal(id, tx))!;
          await recordAuditChange(tx, {
            actor,
            entityType: 'property',
            entityId: id,
            label: after.title,
            action: 'property.photo_removed',
            before: { photoIds: before.photos.map((photo) => photo.id) },
            after: { photoIds: after.photos.map((photo) => photo.id) },
          });
          return {
            property: after,
            key: photo.storageKey,
            role: actor.role,
          };
        },
      );

      await cleanup([key], requestId);

      return propertyDto(property, storage, role);
    },
  };
}

export type PropertyService = ReturnType<typeof createPropertyService>;
