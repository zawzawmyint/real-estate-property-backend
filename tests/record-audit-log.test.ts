import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { authFixture } from './auth-fixture.js';
import {
  recordAuditChange,
  recordDealAudit,
} from '../src/modules/audit-log/audit-log.events.js';
import { decodeChanges } from '../src/modules/audit-log/audit-log.changes.js';
import { parseListQuery } from '../src/modules/audit-log/audit-log.schema.js';

it('records only allowlisted identifiers for deal actions and accepts deal filters', async () => {
  const f = await authFixture();
  const actor = { id: randomUUID(), name: 'Manager', role: 'manager' } as const;
  const dealId = randomUUID();
  const entryId = randomUUID();
  const privateInput = {
    note: 'private note',
    reference: 'private reference',
    reason: 'private reason',
  };

  try {
    await f.database.$transaction(async (tx) => {
      await recordDealAudit(tx, {
        actor,
        dealId,
        action: 'deal.terms_updated',
      });
      await recordDealAudit(tx, {
        ...privateInput,
        actor,
        dealId,
        entryId,
        action: 'deal.entry_voided',
      });
    });

    const events = await f.database.recordAuditEvent.findMany({
      where: { entityType: 'deal', entityId: dealId },
    });
    expect(events).toHaveLength(2);
    const entryEvent = events.find(
      (event) => event.action === 'deal.entry_voided',
    )!;
    expect(entryEvent).toMatchObject({
      actorId: actor.id,
      entityLabel: 'Deal ' + dealId,
    });
    expect(decodeChanges(entryEvent.action, entryEvent.changesJson)).toEqual([
      { field: 'entryId', redacted: false, before: null, after: entryId },
    ]);
    expect(
      decodeChanges(
        'deal.terms_updated',
        events.find((event) => event.action === 'deal.terms_updated')!
          .changesJson,
      ),
    ).toEqual([]);
    expect(
      parseListQuery(
        '/?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z&entityType=deal&action=deal.entry_voided',
      ),
    ).toMatchObject({ entityType: 'deal', action: 'deal.entry_voided' });
  } finally {
    await f.close();
  }
});

it('retains only the changed context marker for a detached lead', async () => {
  const f = await authFixture();
  try {
    await f.database.$transaction((tx) =>
      recordAuditChange(tx, {
        actor: null,
        source: 'system',
        entityType: 'lead',
        entityId: randomUUID(),
        action: 'lead.updated',
        before: {
          propertyId: null,
          propertyTitleSnapshot: 'private prior context',
        },
        after: { propertyId: null, propertyTitleSnapshot: null },
      }),
    );
    const event = await f.database.recordAuditEvent.findFirstOrThrow();
    expect(JSON.parse(event.changesJson)).toEqual([
      { field: 'propertyTitleSnapshot', redacted: true },
    ]);
    expect(event.actorName).toBeNull();
  } finally {
    await f.close();
  }
});
