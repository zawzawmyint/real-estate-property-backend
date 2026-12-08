import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createDatabase } from '../src/infrastructure/database/client.js';

it('adds empty financial tables without modifying existing Won leads, staff or listings', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agency-deal-migration-'));
  const database = await createDatabase(
    `file:${join(directory, 'upgrade.db')}`,
  );
  try {
    const root = new URL('../prisma/migrations/', import.meta.url);
    const migrations = (await readdir(root))
      .filter((name) => /^\d/.test(name))
      .sort();
    const target = migrations.findIndex((name) =>
      name.endsWith('_deal_commissions'),
    );
    expect(target).toBeGreaterThan(0);

    async function apply(name: string) {
      const sql = await readFile(
        new URL(`${name}/migration.sql`, root),
        'utf8',
      );
      for (const statement of sql
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean))
        await database.$executeRawUnsafe(statement);
    }

    for (const migration of migrations.slice(0, target)) await apply(migration);
    const existingAgent = await database.user.create({
      data: {
        id: 'existing-agent',
        name: 'Existing agent',
        email: 'agent@example.test',
      },
    });
    const existingProperty = await database.property.create({
      data: {
        title: 'Existing listing',
        purpose: 'sale',
        priceFils: 250000000n,
      },
    });
    const existingLead = await database.lead.create({
      data: {
        name: 'Existing Won lead',
        searchName: 'existing won lead',
        searchPhone: '',
        searchEmail: '',
        searchPropertyTitle: 'existing listing',
        purpose: 'sale',
        source: 'walk_in',
        stage: 'won',
        propertyId: existingProperty.id,
        assignedAgentId: existingAgent.id,
      },
    });

    for (const migration of migrations.slice(target)) await apply(migration);
    expect(await database.user.findMany()).toEqual([existingAgent]);
    expect(await database.property.findMany()).toEqual([existingProperty]);
    expect(await database.lead.findMany()).toEqual([existingLead]);
    expect(await database.deal.count()).toBe(0);
    expect(await database.dealSlot.count()).toBe(0);
    expect(await database.commissionEntry.count()).toBe(0);
    expect(await database.dealMutationReceipt.count()).toBe(0);
    expect(await database.$queryRaw`PRAGMA foreign_key_check`).toEqual([]);
  } finally {
    await database.$disconnect();
    await rm(directory, { recursive: true, force: true });
  }
});
