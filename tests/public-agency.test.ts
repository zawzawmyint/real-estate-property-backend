import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { authFixture } from './auth-fixture.js';
import { createApp } from '../src/app.js';
import {
  publicAgentDetailDto,
  publicAgentSummaryDto,
} from '../src/modules/agency/agency.dto.js';

const fixture = await authFixture();
afterAll(() => fixture.close());
const agency = {
  name: 'Agency',
  isDemo: true,
  phone: null,
  email: null,
  address: null,
  officeHours: [],
  timeZone: 'Asia/Dubai',
  mapUrl: null,
};
const profile = {
  slug: 'sample-agent',
  name: 'Sample Agent',
  title: 'Demo advisor',
  specialties: ['Homes'],
  portrait: {
    src: '/images/agents/sample-agent.webp',
    width: 800,
    height: 1000,
  },
  isDemo: true,
  introduction: 'Fictional introduction.',
  biography: ['Fictional biography.'],
  languages: ['English'],
  publicPhone: null,
  publicEmail: null,
  published: true,
};
function app(catalog: unknown) {
  return createApp(
    fixture.env,
    fixture.auth,
    fixture.database,
    undefined,
    () => catalog,
  );
}

it('publishes a safe demo catalog without actionable invented contacts', async () => {
  const agencyResponse = await request(fixture.app).get(
    '/api/v1/public/agency',
  );
  expect(agencyResponse.status).toBe(200);
  expect(agencyResponse.body).toEqual({
    ...agency,
    name: 'Avenor Properties',
    resolvedLanguages: { address: null, officeHours: null },
  });
  const directory = await request(fixture.app).get('/api/v1/public/agents');
  expect(directory.status).toBe(200);
  expect(
    directory.body.items.map((item: { slug: string }) => item.slug),
  ).toEqual(['amira-hassan', 'daniel-brooks', 'leila-mansour']);
  expect(directory.body.total).toBe(3);
  for (const item of directory.body.items) {
    expect(Object.keys(item).sort()).toEqual(
      [
        'slug',
        'name',
        'title',
        'specialties',
        'languages',
        'portrait',
        'isDemo',
        'resolvedLanguages',
      ].sort(),
    );
    expect(item.isDemo).toBe(true);
    const detail = await request(fixture.app).get(
      `/api/v1/public/agents/${item.slug}`,
    );
    expect(detail.body.publicPhone).toBeNull();
    expect(detail.body.publicEmail).toBeNull();
    expect(detail.headers['cache-control']).toBe('no-store');
  }
});

it('detaches summary and detail languages from the catalog', () => {
  const source = { ...profile, languages: ['Arabic', 'English'] };
  const summary = publicAgentSummaryDto(source);
  const detail = publicAgentDetailDto(source);

  expect(summary).toEqual({
    slug: 'sample-agent',
    name: 'Sample Agent',
    title: 'Demo advisor',
    specialties: ['Homes'],
    languages: ['Arabic', 'English'],
    portrait: profile.portrait,
    isDemo: true,
    resolvedLanguages: { title: 'en', specialties: 'en' },
  });
  expect(detail).toEqual({
    ...summary,
    introduction: 'Fictional introduction.',
    biography: ['Fictional biography.'],
    publicPhone: null,
    publicEmail: null,
    resolvedLanguages: {
      ...summary.resolvedLanguages,
      introduction: 'en',
      biography: 'en',
    },
  });
  expect(summary.languages).not.toBe(source.languages);
  expect(detail.languages).not.toBe(source.languages);
  summary.languages.push('French');
  detail.languages.reverse();
  expect(source.languages).toEqual(['Arabic', 'English']);
});

it('publishes empty and maximal languages in authored order with trimmed values', async () => {
  const languages = [
    'Zulu',
    'Arabic',
    'English',
    'French',
    'Hindi',
    'Urdu',
    'Tamil',
    'L'.repeat(80),
  ];
  const application = app({
    agency,
    agents: [
      { ...profile, slug: 'empty-agent', name: 'A', languages: [] },
      { ...profile, languages: languages.map((language) => ` ${language} `) },
    ],
  });
  const response = await request(application).get('/api/v1/public/agents');

  expect(response.status).toBe(200);
  expect(response.body.total).toBe(2);
  expect(response.body.items[0].languages).toEqual([]);
  expect(response.body.items[1].languages).toEqual(languages);
  const detail = await request(application).get(
    '/api/v1/public/agents/sample-agent',
  );
  expect(detail.status).toBe(200);
  expect(detail.body.languages).toEqual(languages);
});

it('filters unpublished profiles, sorts by name then slug, and supports an empty directory', async () => {
  const application = app({
    agency,
    agents: [
      { ...profile, slug: 'z-agent', name: 'Zed' },
      { ...profile, slug: 'b-agent' },
      { ...profile, slug: 'a-agent' },
      { ...profile, slug: 'draft-agent', published: false },
    ],
  });
  const response = await request(application).get('/api/v1/public/agents');
  expect(response.status).toBe(200);
  expect(
    response.body.items.map((item: { slug: string }) => item.slug),
  ).toEqual(['a-agent', 'b-agent', 'z-agent']);
  expect(response.body.total).toBe(3);
  const detail = await request(application).get(
    '/api/v1/public/agents/a-agent',
  );
  expect(Object.keys(detail.body).sort()).toEqual(
    [
      'slug',
      'name',
      'title',
      'specialties',
      'portrait',
      'isDemo',
      'introduction',
      'biography',
      'languages',
      'publicPhone',
      'publicEmail',
      'resolvedLanguages',
    ].sort(),
  );
  for (const slug of ['draft-agent', 'unknown', 'UPPER', 'bad--slug']) {
    const missing = await request(application).get(
      `/api/v1/public/agents/${slug}`,
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error.message).toBe('Agent not found');
  }
  expect(
    (await request(app({ agency, agents: [] })).get('/api/v1/public/agents'))
      .body,
  ).toEqual({ items: [], total: 0 });
});

it('rejects every query key on content routes with no-store safe envelopes', async () => {
  for (const path of ['agency', 'agents', 'agents/amira-hassan']) {
    for (const query of ['?page=1', '?x=1&x=2']) {
      const response = await request(fixture.app).get(
        `/api/v1/public/${path}${query}`,
      );
      expect(response.status).toBe(400);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.error.requestId).toBe(
        response.headers['x-request-id'],
      );
    }
  }
});

it('returns the safe missing-agent response for invalid URI encoding', async () => {
  const response = await request(fixture.app).get(
    '/api/v1/public/agents/%E0%A4%A',
  );
  expect(response.status).toBe(404);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.error.message).toBe('Agent not found');
});

it('fails closed for invalid catalog bounds, contacts, publication flags and assets', async () => {
  const invalid = [
    {
      agency,
      agents: Array.from({ length: 25 }, (_, i) => ({
        ...profile,
        slug: `agent-${i}`,
      })),
    },
    { agency, agents: [profile, profile] },
    { agency, agents: [{ ...profile, published: 'yes' }] },
    { agency, agents: [{ ...profile, biography: [] }] },
    { agency, agents: [{ ...profile, translations: { ar: { title: ' ' } } }] },
    {
      agency,
      agents: [
        { ...profile, translations: { ar: { biography: [' ', 'محتوى'] } } },
      ],
    },
    {
      agency,
      agents: [
        { ...profile, translations: { ar: { publicPhone: 'PRIVATE' } } },
      ],
    },
    { agency, agents: [{ ...profile, languages: Array(9).fill('English') }] },
    { agency, agents: [{ ...profile, languages: ['L'.repeat(81)] }] },
    { agency, agents: [{ ...profile, languages: ['   '] }] },
    {
      agency,
      agents: [
        {
          ...profile,
          portrait: {
            ...profile.portrait,
            src: 'https://private.test/avatar.svg',
          },
        },
      ],
    },
    { agency, agents: [{ ...profile, publicEmail: 'invalid' }] },
    {
      agency: { ...agency, mapUrl: 'https://secret:password@example.test' },
      agents: [],
    },
    { agency: { ...agency, mapUrl: 'javascript:alert(1)' }, agents: [] },
    { agency: { ...agency, privateSecret: 'PRIVATE' }, agents: [] },
  ];
  for (const catalog of invalid) {
    const application = app(catalog);
    for (const path of ['agency', 'agents', 'agents/sample-agent']) {
      const response = await request(application).get(`/api/v1/public/${path}`);
      expect(response.status).toBe(503);
      expect(response.body.error.message).toBe(
        'Public agency content is unavailable',
      );
      expect(JSON.stringify(response.body)).not.toMatch(
        /PRIVATE|password|avatar/,
      );
    }
    expect((await request(application).get('/api/v1/health')).status).toBe(200);
  }
});

it('selects a whole translated field or reports the actual fallback language', async () => {
  const catalog = {
    agency: {
      ...agency,
      address: 'Dubai address',
      officeHours: [{ days: 'Monday', hours: 'Morning' }],
      translations: {
        ar: {
          address: null,
          officeHours: [{ days: 'الثلاثاء', hours: 'مساءً' }],
        },
      },
    },
    agents: [
      {
        ...profile,
        translations: {
          ar: {
            title: ' مستشار عقاري ',
            specialties: [],
            introduction: null,
            biography: [],
          },
        },
      },
      {
        ...profile,
        slug: 'unpublished',
        translations: { ar: { title: 'خاص' } },
        published: false,
      },
    ],
  };
  const application = app(catalog);
  const get = (path: string, language = 'ar') =>
    request(application)
      .get('/api/v1/public/' + path)
      .set('Accept-Language', language);

  expect((await get('agency')).body).toMatchObject({
    address: 'Dubai address',
    officeHours: [{ days: 'الثلاثاء', hours: 'مساءً' }],
    resolvedLanguages: { address: 'en', officeHours: 'ar' },
  });
  const directory = await get('agents', 'ar;q=0.8, en;q=0.8');
  expect(directory.body.total).toBe(1);
  expect(directory.body.items[0]).toMatchObject({
    title: 'مستشار عقاري',
    specialties: ['Homes'],
    resolvedLanguages: { title: 'ar', specialties: 'en' },
  });
  const detail = await get('agents/sample-agent');
  expect(detail.body.biography).toEqual(profile.biography);
  expect(detail.body.resolvedLanguages).toEqual({
    title: 'ar',
    specialties: 'en',
    introduction: 'en',
    biography: 'en',
  });
  expect(detail.body).not.toHaveProperty('translations');
  expect((await get('agents/unpublished')).status).toBe(404);
  expect(
    (await get('agents', 'ar;q=0, fr;q=1')).headers['content-language'],
  ).toBe('en');
  expect(
    (await get('agents', ['ar', ...Array(16).fill('fr')].join(','))).headers[
      'content-language'
    ],
  ).toBe('en');
  expect(
    (await get('agents', 'ar, ' + ' '.repeat(520) + 'en')).headers[
      'content-language'
    ],
  ).toBe('en');

  const empty = await request(
    app({
      agency,
      agents: [
        {
          ...profile,
          specialties: [],
          translations: { ar: { specialties: null } },
        },
      ],
    }),
  )
    .get('/api/v1/public/agents')
    .set('Accept-Language', 'ar');
  expect(empty.body.items[0].resolvedLanguages).toEqual({
    title: 'en',
    specialties: null,
  });
});
