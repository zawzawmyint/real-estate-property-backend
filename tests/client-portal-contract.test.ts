import { fileURLToPath } from 'node:url';
import { bundle, createConfig, lint } from '@redocly/openapi-core';
import { expect, it } from 'vitest';

it.each(['client-portal.openapi.yaml', 'openapi.yaml'])(
  'resolves client portal paths, property summary and both cookie realms in %s',
  async (file) => {
    const ref = fileURLToPath(new URL('../docs/api/' + file, import.meta.url));
    const config = await createConfig({
      extends: [],
      rules: { struct: 'error', 'security-defined': 'error' },
    });
    const resolved = await bundle({ ref, config, dereference: true });
    expect(resolved.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const problems = await lint({ ref, config });
    expect(
      problems
        .filter(
          (p) =>
            p.severity === 'error' &&
            (file !== 'openapi.yaml' ||
              p.location.some((l) => l.pointer?.includes('client'))),
        )
        .map((p) => p.message),
    ).toEqual([]);
    const doc = resolved.bundle.parsed as {
      paths: Record<
        string,
        Record<
          string,
          {
            security: object[];
            responses: Record<
              string,
              {
                content: Record<
                  string,
                  { schema: { properties: Record<string, unknown> } }
                >;
              }
            >;
          }
        >
      >;
    };
    const saved = doc.paths['/api/v1/client/saved-properties']!.get!;
    expect(saved.security).toEqual([{ ClientCookie: [] }]);
    const ids = doc.paths['/api/v1/client/saved-properties/state']!.get!;
    expect(ids.security).toEqual([{ ClientCookie: [] }]);
    expect(
      ids.responses['200']!.content['application/json']!.schema.properties,
    ).toEqual({
      propertyIds: {
        type: 'array',
        uniqueItems: true,
        maxItems: 200,
        items: { type: 'string', format: 'uuid' },
      },
    });
    const controls = doc.paths['/api/v1/staff/leads/{leadId}/client-link']!;
    expect(Object.keys(controls)).toEqual(['delete']);
    expect(controls.delete!.security).toEqual([{ StaffCookie: [] }]);
    expect(Object.keys(doc.paths['/api/v1/client/viewings']!)).toEqual(['get']);
    const signup = doc.paths['/api/v1/client-auth/sign-up/email']!.post!;
    expect(
      Object.keys(
        signup.responses['200']!.content['application/json']!.schema.properties,
      ),
    ).toEqual(['status']);
  },
);
