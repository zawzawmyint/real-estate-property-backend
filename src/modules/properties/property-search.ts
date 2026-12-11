import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

import { normalizeSearchText } from '../../shared/search/normalize-search-text.js';

export function propertySearchFields(input: {
  title?: string | undefined;
  titleAr?: string | null | undefined;
  city?: string | null | undefined;
  community?: string | null | undefined;
}) {
  return {
    ...(input.title !== undefined
      ? { searchTitle: normalizeSearchText(input.title) }
      : {}),
    ...(input.titleAr !== undefined
      ? { searchTitleAr: normalizeSearchText(input.titleAr) }
      : {}),
    ...(input.city !== undefined
      ? { searchCity: normalizeSearchText(input.city) }
      : {}),
    ...(input.community !== undefined
      ? { searchCommunity: normalizeSearchText(input.community) }
      : {}),
  };
}

async function* searchRows(
  database: Pick<Prisma.TransactionClient, 'property'>,
) {
  let cursor: string | undefined;

  while (true) {
    const rows = await database.property.findMany({
      orderBy: { id: 'asc' },
      ...(cursor ? { where: { id: { gt: cursor } } } : {}),
      take: 200,
      select: {
        id: true,
        title: true,
        titleAr: true,
        city: true,
        community: true,
        searchTitle: true,
        searchTitleAr: true,
        searchCity: true,
        searchCommunity: true,
      },
    });
    if (!rows.length) break;

    yield* rows;
    cursor = rows.at(-1)!.id;
  }
}

export async function verifyPropertySearch(database: PrismaClient) {
  for await (const row of searchRows(database)) {
    const fields = propertySearchFields(row);
    if (
      row.searchTitle !== fields.searchTitle ||
      row.searchTitleAr !== fields.searchTitleAr ||
      row.searchCity !== fields.searchCity ||
      row.searchCommunity !== fields.searchCommunity
    )
      throw new Error(
        'Property search data is inconsistent; stop writes and run bun run db:migrate',
      );
  }
}

/** Run with application writes stopped after schema migrations; safe to rerun. */
export async function backfillPropertySearch(database: PrismaClient) {
  await database.$transaction(
    async (tx) => {
      for await (const row of searchRows(tx)) {
        const fields = propertySearchFields(row);
        if (
          row.searchTitle !== fields.searchTitle ||
          row.searchTitleAr !== fields.searchTitleAr ||
          row.searchCity !== fields.searchCity ||
          row.searchCommunity !== fields.searchCommunity
        ) {
          // Raw UPDATE preserves the property's business updatedAt timestamp.
          await tx.$executeRaw`UPDATE Property SET searchTitle = ${fields.searchTitle!},
            searchTitleAr = ${fields.searchTitleAr!}, searchCity = ${fields.searchCity!}, searchCommunity = ${fields.searchCommunity!}
            WHERE id = ${row.id}`;
        }
      }
    },
    { timeout: 120_000 },
  );
}
