import { fileURLToPath } from 'node:url';
import { bundle, createConfig, lint } from '@redocly/openapi-core';
import { expect, it } from 'vitest';

const config = await createConfig({ extends: [], rules: { struct: 'error' } });

it.each(['openapi.yaml', 'public-agency.openapi.yaml'])(
  'exposes exact editorial metadata and negotiation in %s',
  async (file) => {
    const ref = fileURLToPath(new URL('../docs/api/' + file, import.meta.url));
    const resolved = await bundle({ ref, config, dereference: true });
    expect(
      resolved.problems.filter((problem) => problem.severity === 'error'),
    ).toEqual([]);
    const doc = resolved.bundle.parsed;
    const nullable = { type: ['string', 'null'], enum: ['en', 'ar', null] };
    const required = { type: 'string', enum: ['en', 'ar'] };
    const agentSummary = { title: required, specialties: nullable };
    for (const [name, fields] of Object.entries({
      PublicAgency: { address: nullable, officeHours: nullable },
      PublicAgentSummary: agentSummary,
      PublicAgentDetail: {
        ...agentSummary,
        introduction: required,
        biography: required,
      },
    })) {
      const schema = doc.components.schemas[name];
      expect(schema.required).toContain('resolvedLanguages');
      expect(schema.properties.resolvedLanguages).toMatchObject({
        additionalProperties: false,
        required: Object.keys(fields),
      });
      expect(schema.properties.resolvedLanguages.properties).toEqual(fields);
    }

    for (const path of ['agency', 'agents', 'agents/{slug}']) {
      const operation = doc.paths['/api/v1/public/' + path].get;
      expect(operation.parameters).toContainEqual(
        expect.objectContaining({
          name: 'Accept-Language',
          in: 'header',
        }),
      );
      expect(operation.responses['200'].headers).toMatchObject({
        'Content-Language': { schema: { enum: ['en', 'ar'] } },
        Vary: { schema: { type: 'string' } },
        'Cache-Control': { schema: { const: 'no-store' } },
      });
    }
    expect(
      (await lint({ ref, config })).filter(
        (problem) =>
          problem.severity === 'error' &&
          (file !== 'openapi.yaml' ||
            problem.location.some((location) =>
              /PublicAgency|PublicAgent|\/public~1agenc|\/public~1agents/.test(
                location.pointer ?? '',
              ),
            )),
      ),
    ).toEqual([]);
  },
);

it('publishes new property fields through current shared projections and preserves historical shells', async () => {
  const ref = fileURLToPath(
    new URL('../docs/api/openapi.yaml', import.meta.url),
  );
  const { bundle: resolved } = await bundle({ ref, config, dereference: true });
  const doc = resolved.parsed;
  const titleAr = { type: ['string', 'null'], minLength: 1, maxLength: 160 };
  const descriptionAr = {
    type: ['string', 'null'],
    minLength: 1,
    maxLength: 10000,
  };
  const schemas = doc.components.schemas;
  for (const schema of [schemas.PublicPropertyDetail, schemas.StaffProperty]) {
    expect(schema.required).toEqual(
      expect.arrayContaining([
        'title',
        'description',
        'titleAr',
        'descriptionAr',
      ]),
    );
    expect(schema.properties).toMatchObject({ titleAr, descriptionAr });
  }
  for (const schema of [schemas.CreateProperty, schemas.PatchProperty]) {
    expect(schema.required).not.toContain('titleAr');
    expect(schema.required).not.toContain('descriptionAr');
    expect(schema.properties).toMatchObject({ titleAr, descriptionAr });
  }
  const summary = schemas.PublicPropertySummary;
  expect(summary.required).toContain('titleAr');
  expect(summary.properties.titleAr).toEqual(titleAr);
  expect(summary.properties).not.toHaveProperty('descriptionAr');

  const response =
    doc.paths['/api/v1/staff/leads/{id}/property-matches'].get.responses['200']
      .content['application/json'].schema;
  expect(response.properties.items.items).toEqual(summary);
  expect(schemas.ClientSavedProperty.oneOf[0].properties.property).toEqual(
    summary,
  );
  expect(schemas.ClientSavedProperty.oneOf[1].properties.property).toEqual({
    type: 'null',
  });
  expect(
    schemas.ClientViewing.properties.property.properties,
  ).not.toHaveProperty('titleAr');
  const chat =
    doc.paths['/api/v1/public/chat'].post.responses['200'].content[
      'application/json'
    ].schema;
  expect(chat.properties.properties.items).toEqual(summary);
});
