import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { createDatabase } from '../src/infrastructure/database/client.js';

it('adds empty client tables to a populated database without claiming leads or changing staff records', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agency-client-migration-'));
  const database = await createDatabase(
    `file:${join(directory, 'upgrade.db')}`,
  );
  try {
    const root = new URL('../prisma/migrations/', import.meta.url);
    const migrations = (await readdir(root))
      .filter((name) => /^\d/.test(name))
      .sort();
    const target = migrations.findIndex((name) =>
      name.endsWith('_client_portal'),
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
    await database.user.create({
      data: {
        id: 'retained-staff',
        name: 'Existing agent',
        email: 'same@example.test',
        role: 'agent',
      },
    });
    await database.$executeRaw`INSERT INTO Property (id, title, purpose, updatedAt)
      VALUES ('retained-property', 'Existing home', 'sale', CURRENT_TIMESTAMP)`;
    await database.lead.create({
      data: {
        id: 'retained-lead',
        name: 'Existing client',
        email: 'same@example.test',
        searchName: 'existing client',
        searchPhone: '',
        searchEmail: 'same@example.test',
        searchPropertyTitle: '',
        purpose: 'sale',
        source: 'website',
        assignedAgentId: 'retained-staff',
      },
    });
    await database.viewing.create({
      data: {
        id: 'retained-viewing',
        submissionId: 'retained-submission',
        actorScope: 'retained-staff',
        payloadHash: 'fixture',
        leadId: 'retained-lead',
        propertyId: 'retained-property',
        propertyTitleSnapshot: 'Existing home',
        startsAt: new Date('2026-12-01T06:00:00Z'),
        endsAt: new Date('2026-12-01T07:00:00Z'),
      },
    });
    const before = {
      staff: await database.user.findMany(),
      properties: await database.property.findMany({
        select: {
          id: true,
          title: true,
          purpose: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      leads: await database.lead.findMany(),
      viewings: await database.viewing.findMany(),
    };
    for (const migration of migrations.slice(target)) await apply(migration);
    expect({
      staff: await database.user.findMany(),
      properties: await database.property.findMany({
        select: {
          id: true,
          title: true,
          purpose: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      leads: await database.lead.findMany(),
      viewings: await database.viewing.findMany(),
    }).toEqual(before);
    expect(await database.clientUser.count()).toBe(0);
    expect(await database.clientLeadLink.count()).toBe(0);
    expect(await database.clientLeadInvitation.count()).toBe(0);
    expect(await database.clientSavedProperty.count()).toBe(0);
    await database.clientUser.create({
      data: {
        id: 'independent-client',
        name: 'Client',
        email: 'same@example.test',
      },
    });
    expect(await database.user.count()).toBe(1);
    expect(await database.clientUser.count()).toBe(1);
    expect(await database.$queryRawUnsafe('PRAGMA foreign_key_check')).toEqual(
      [],
    );
  } finally {
    await database.$disconnect();
    await rm(directory, { recursive: true, force: true });
  }
});
