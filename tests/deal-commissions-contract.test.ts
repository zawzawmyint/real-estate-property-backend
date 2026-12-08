import { fileURLToPath } from 'node:url';
import { bundle, createConfig, lint } from '@redocly/openapi-core';
import { expect, it } from 'vitest';

type Shape = { properties: Record<string, unknown> };
type Operation = {
  security: object[];
  responses: Record<
    string,
    { content: { 'application/json': { schema: Shape & { oneOf?: Shape[] } } } }
  >;
};

it.each(['deal-commissions.openapi.yaml', 'openapi.yaml'])(
  'resolves staff-only operations and separate role schemas in %s',
  async (file) => {
    const ref = fileURLToPath(new URL('../docs/api/' + file, import.meta.url));
    const config = await createConfig({
      extends: [],
      rules: { struct: 'error', 'security-defined': 'error' },
    });
    const resolved = await bundle({ ref, config, dereference: true });
    expect(
      resolved.problems.filter((problem) => problem.severity === 'error'),
    ).toEqual([]);
    expect(
      (await lint({ ref, config })).filter(
        (problem) =>
          problem.severity === 'error' &&
          (file !== 'openapi.yaml' ||
            problem.location.some((location) =>
              location.pointer?.includes('deals'),
            )),
      ),
    ).toEqual([]);

    const paths = resolved.bundle.parsed.paths as Record<
      string,
      Record<string, Operation>
    >;
    const dealPaths = Object.entries(paths).filter(([path]) =>
      path.startsWith('/api/v1/staff/deals'),
    );
    expect(
      dealPaths.map(([path, methods]) => [
        path.split('/deals')[1],
        Object.keys(methods).sort(),
      ]),
    ).toEqual([
      ['', ['get', 'post']],
      ['/by-lead/{leadId}', ['get']],
      ['/{id}', ['get', 'patch']],
      ['/{id}/receipts', ['post']],
      ['/{id}/payouts', ['post']],
      ['/{id}/entries/{entryId}/void', ['post']],
      ['/{id}/void', ['post']],
      ['/{id}/replacement', ['post']],
    ]);
    for (const [, methods] of dealPaths)
      for (const operation of Object.values(methods))
        expect(operation.security).toEqual([{ StaffCookie: [] }]);

    const details =
      paths['/api/v1/staff/deals/{id}']!.get!.responses['200']!.content[
        'application/json'
      ].schema.oneOf!;
    expect(details[0]!.properties).toHaveProperty('currentLeadStage');
    expect(details[0]!.properties).toHaveProperty('agentShareBps');
    expect(Object.keys(details[1]!.properties).sort()).toEqual([
      'agentEntitlementFils',
      'agentOutstandingFils',
      'closedOn',
      'collectionStatus',
      'currency',
      'eligiblePayoutFils',
      'id',
      'paidFils',
      'paymentStatus',
      'payouts',
      'property',
      'purpose',
      'status',
      'version',
    ]);
  },
);
