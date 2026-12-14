import { fileURLToPath } from 'node:url';
import { bundle, createConfig, lint } from '@redocly/openapi-core';
import { expect, it } from 'vitest';

type Operation = {
  security: Record<string, never[]>[];
  parameters?: { name: string; in: string; required?: boolean }[];
  responses: Record<string, { content?: Record<string, unknown> }>;
  requestBody?: { content: Record<string, unknown> };
};

it.each(['private-document-uploads.openapi.yaml', 'openapi.yaml'])(
  'resolves the private document contracts and session boundaries in %s',
  async (file) => {
    const ref = fileURLToPath(new URL('../docs/api/' + file, import.meta.url));
    const config = await createConfig({
      extends: [],
      rules: {
        'security-defined': 'error',
        struct: 'error',
        'path-parameters-defined': 'error',
      },
    });
    const resolved = await bundle({ ref, config, dereference: true });
    expect(
      resolved.problems.filter(({ severity }) => severity === 'error'),
    ).toEqual([]);
    expect(
      (await lint({ ref, config }))
        .filter(
          (problem) =>
            problem.severity === 'error' &&
            (file !== 'openapi.yaml' ||
              problem.location.some(({ pointer }) =>
                pointer?.includes('document'),
              )),
        )
        .map(({ message }) => message),
    ).toEqual([]);

    const contract = resolved.bundle.parsed as {
      paths: Record<string, Record<string, Operation>>;
    };
    const entries = Object.entries(contract.paths).filter(([path]) =>
      path.includes('/documents'),
    );
    expect(entries).toHaveLength(21);

    for (const [path, operations] of entries) {
      const staff = path.startsWith('/api/v1/staff/');
      const publicAvailability = path === '/api/v1/public/documents';

      for (const [method, operation] of Object.entries(operations)) {
        expect(operation.security).toEqual(
          publicAvailability
            ? []
            : [staff ? { StaffCookie: [] } : { ClientCookie: [] }],
        );
        if (method !== 'get') {
          expect(operation.parameters).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                name: 'Idempotency-Key',
                in: 'header',
                required: true,
              }),
              expect.objectContaining({
                name: 'Origin',
                in: 'header',
                required: true,
              }),
            ]),
          );
        }

        if (path.includes('/files/')) {
          expect(operation.parameters).toContainEqual(
            expect.objectContaining({
              name: 'mode',
              in: 'query',
              required: true,
            }),
          );
          expect(
            Object.keys(operation.responses['200']!.content ?? {}),
          ).toEqual(['application/pdf', 'image/jpeg', 'image/png']);
        }
      }
    }
    expect(
      Object.keys(
        contract.paths['/api/v1/client/documents/requests/{requestId}/submit']!
          .post!.requestBody!.content,
      ),
    ).toEqual(['application/json', 'multipart/form-data']);
  },
);
