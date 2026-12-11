import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { leadFixture } from './lead-fixture.js';
import { toData } from '../src/modules/properties/properties.schema.js';

const fixture = await leadFixture();
afterAll(() => fixture.close());

it('negotiates Arabic editorial content independently of authored identity', async () => {
  const response = await request(fixture.app)
    .get('/api/v1/public/agents/amira-hassan')
    .set('Accept-Language', 'en;q=0.5, ar-AE;q=0.9');
  expect(response.status).toBe(200);
  expect(response.headers['content-language']).toBe('ar');
  expect(response.headers.vary).toMatch(/Accept-Language/i);
  expect(response.body.name).toBe('Amira Hassan');
  expect(response.body.resolvedLanguages).toEqual({
    title: 'ar',
    specialties: 'ar',
    introduction: 'ar',
    biography: 'ar',
  });
  expect(response.body).not.toHaveProperty('translations');
});

it('defaults editorial content to English for an invalid range list', async () => {
  const response = await request(fixture.app)
    .get('/api/v1/public/agency')
    .set('Accept-Language', 'ar, en;q=1.01');
  expect(response.status).toBe(200);
  expect(response.headers['content-language']).toBe('en');
  expect(response.body.resolvedLanguages).toEqual({
    address: null,
    officeHours: null,
  });
});

it('maps only authored Arabic fields and derives a normalized search value', () => {
  expect(toData({ titleAr: 'ا\u0654براج', descriptionAr: null })).toEqual({
    titleAr: 'ا\u0654براج',
    descriptionAr: null,
    searchTitleAr: 'أبراج',
  });
  expect(toData({ titleAr: null })).toEqual({
    titleAr: null,
    searchTitleAr: '',
  });
});

it('writes Arabic through staff permissions and retains English and private boundaries', async () => {
  const base = '/api/v1/staff/properties';
  const write = (method: 'post' | 'patch', path = base, role = 'manager') => {
    const client = request(fixture.app);
    return client[method](path)
      .set('Origin', fixture.env.APP_ORIGIN)
      .set('Cookie', fixture.cookies[role]!);
  };

  const english = {
    title: 'Bilingual study',
    purpose: 'sale',
    ownerName: 'Owner',
  };
  const titleAr = 'ا\u0654براج دبي';
  const descriptionAr = 'وصف خاص للاختبار';
  const bilingual = {
    ...english,
    titleAr: ` ${titleAr} `,
    descriptionAr: ` ${descriptionAr} `,
  };
  expect((await write('post', base, 'agent').send(bilingual)).status).toBe(403);
  const empty = await write('post').send(english);
  expect(empty.body).toMatchObject({ titleAr: null, descriptionAr: null });

  const created = await write('post', base, 'admin').send(bilingual);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect(created.body).toMatchObject({
    title: english.title,
    titleAr,
    descriptionAr,
  });
  const id = created.body.id;
  const path = `${base}/${id}`;

  for (const invalid of [
    { titleAr: ' ' },
    { titleAr: 'ا'.repeat(161) },
    { descriptionAr: 'ا'.repeat(10001) },
    { descriptionAr: false },
    { searchTitleAr: 'spoof' },
  ]) {
    expect((await write('patch', path).send(invalid)).status).toBe(400);
  }
  const normalized = await request(fixture.app)
    .get(base)
    .query({ q: 'أبراج', purpose: 'sale', pageSize: 1 })
    .set('Cookie', fixture.cookies.agent!);
  expect(normalized.status).toBe(200);
  expect(normalized.body.items).toEqual([
    expect.objectContaining({ id, titleAr }),
  ]);
  expect(normalized.body.items[0]).not.toHaveProperty('ownerName');

  const changed = await write('patch', path).send({ city: 'Dubai' });
  expect(changed.body).toMatchObject({ titleAr, descriptionAr });
  await fixture.database
    .$executeRaw`CREATE TRIGGER reject_property_translation_audit
    BEFORE INSERT ON RecordAuditEvent
    WHEN NEW.action = 'property.updated'
    BEGIN SELECT RAISE(ABORT, 'deliberate audit failure'); END`;
  try {
    const failed = await write('patch', path).send({ titleAr: 'عنوان آخر' });
    expect(failed.status).toBe(500);
    expect(
      await fixture.database.property.findUnique({ where: { id } }),
    ).toMatchObject({
      titleAr,
      descriptionAr,
      searchTitleAr: 'أبراج دبي',
    });
  } finally {
    await fixture.database
      .$executeRaw`DROP TRIGGER reject_property_translation_audit`;
  }

  const cleared = await write('patch', path).send({
    titleAr: null,
    descriptionAr: null,
  });
  expect(cleared.body).toMatchObject({
    title: english.title,
    titleAr: null,
    descriptionAr: null,
  });
  expect(
    await fixture.database.property.findUnique({ where: { id } }),
  ).toMatchObject({ searchTitleAr: '' });
  const events = await fixture.database.recordAuditEvent.findMany({
    where: { entityId: id },
  });
  expect(events).toHaveLength(3);
  const create = events.find((event) => event.action === 'property.created')!;
  expect(JSON.parse(create.changesJson)).toEqual(
    expect.arrayContaining([
      { field: 'titleAr', redacted: false, before: null, after: titleAr },
      { field: 'descriptionAr', redacted: true },
    ]),
  );
  expect(JSON.stringify(events)).not.toContain(descriptionAr);
});
