import { createHash } from 'node:crypto';
import { readdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import express from 'express';
import sharp from 'sharp';
import supertest from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { AppError } from '../src/shared/errors/app-error.js';
import { createDocumentStorage } from '../src/modules/documents/storage.js';
import { DOCUMENT_FILE_LIMIT } from '../src/modules/documents/storage.multipart.js';

let root: string;
let png: Buffer;
const scan = vi.fn<(path: string) => Promise<boolean>>();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'document-storage-test-'));
  png = await sharp({
    create: { width: 2, height: 3, channels: 3, background: '#8c5276' },
  })
    .png()
    .toBuffer();
  scan.mockReset().mockResolvedValue(true);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { force: true, recursive: true });
});

function fixture(useScanner = true) {
  const env = parseEnv({
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DOCUMENTS_ENABLED: 'true',
    DOCUMENTS_STORAGE_ROOT: root,
  });
  const storage = createDocumentStorage(env, useScanner ? { scan } : {});
  const app = express();

  app.post('/upload', async (req, res) => {
    try {
      res.json(await storage.parse(req));
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      res.status(error.status).json({ code: error.code });
    }
  });

  return { app, storage, upload: () => supertest(app).post('/upload') };
}

async function entries() {
  return {
    staged: await readdir(join(root, 'staging')),
    published: await readdir(join(root, 'objects')),
  };
}

it('stages, scans and publishes five files in order and returns raster previews', async () => {
  const { upload, storage } = fixture();
  const jpeg = await sharp(png).jpeg().toBuffer();
  const response = await upload()
    .field('metadata', '{"type":"emirates_id"}')
    .attach('files', png, {
      filename: 'private-original.png',
      contentType: 'image/png',
    })
    .attach('files', jpeg, {
      filename: 'private-original.jpg',
      contentType: 'image/jpeg',
    })
    .attach('files', png, 'extra-1.png')
    .attach('files', png, 'extra-2.png')
    .attach('files', png, 'extra-3.png')
    .expect(200);

  expect(response.body.metadata).toEqual({ type: 'emirates_id' });
  expect(response.body.files).toHaveLength(5);
  const [image, photo] = response.body.files;
  expect(image).toEqual({
    key: expect.any(String),
    mediaType: 'image/png',
    bytes: png.length,
    digest: createHash('sha256').update(png).digest('hex'),
  });
  expect(photo.mediaType).toBe('image/jpeg');
  expect(scan).toHaveBeenCalledTimes(5);
  expect(await storage.read(image.key, image.mediaType, false)).toEqual({
    data: png,
    mediaType: 'image/png',
  });
  const preview = await storage.read(photo.key, photo.mediaType, true);
  expect(preview.mediaType).toBe('image/png');
  expect(await sharp(preview.data).metadata()).toMatchObject({
    width: 2,
    height: 3,
    format: 'png',
  });
  expect(await readdir(join(root, 'staging'))).toEqual([]);
});

it('rejects the entire batch if one file is rejected by the scanner', async () => {
  const { upload } = fixture();
  scan.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await upload()
    .field('metadata', '{}')
    .attach('files', png, 'one.png')
    .attach('files', png, 'two.png')
    .expect(422, { code: 'INVALID_DOCUMENT_FILE' });
  expect(await entries()).toEqual({ staged: [], published: [] });
});

it('fails closed for missing or interrupted scanners', async () => {
  const unavailable = fixture(false);
  await unavailable
    .upload()
    .field('metadata', '{}')
    .attach('files', png, 'one.png')
    .expect(503, { code: 'DOCUMENT_SCANNER_UNAVAILABLE' });

  const interrupted = fixture();
  scan.mockRejectedValueOnce(new Error('never return these scanner details'));
  await interrupted
    .upload()
    .field('metadata', '{}')
    .attach('files', png, 'one.png')
    .expect(503, { code: 'DOCUMENT_SCANNER_UNAVAILABLE' });
  expect(await entries()).toEqual({ staged: [], published: [] });
});

it('rejects extension mismatches, spoofed media and malformed images', async () => {
  const { upload } = fixture();
  await upload()
    .field('metadata', '{}')
    .attach('files', png, { filename: 'file.jpg', contentType: 'image/png' })
    .expect(415);
  for (const bytes of [png, png.subarray(0, -6)]) {
    await upload()
      .field('metadata', '{}')
      .attach('files', bytes, bytes === png ? 'one.jpg' : 'one.png')
      .expect(422, { code: 'INVALID_DOCUMENT_FILE' });
  }
  expect(await entries()).toEqual({ staged: [], published: [] });
});

it('rejects malformed or unexpected multipart parts and oversize metadata', async () => {
  const { upload } = fixture();
  await upload()
    .field('metadata', '[')
    .attach('files', png, 'one.png')
    .expect(400);
  await upload()
    .field('metadata', '{}')
    .field('other', 'value')
    .attach('files', png, 'one.png')
    .expect(400);
  await upload()
    .field('metadata', '{}')
    .attach('file', png, 'one.png')
    .expect(400);
  await upload()
    .field('metadata', JSON.stringify({ value: 'x'.repeat(16 * 1024) }))
    .attach('files', png, 'one.png')
    .expect(413);
  await upload().field('metadata', '{}').expect(400);
  expect(scan).not.toHaveBeenCalled();
  expect(await entries()).toEqual({ staged: [], published: [] });
});

it('cleans its private stage when the upload disconnects mid-file', async () => {
  const { app } = fixture();
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise<void>((done) => server.once('listening', done));
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing HTTP address');
    const outbound = request({
      method: 'POST',
      host: '127.0.0.1',
      port: address.port,
      path: '/upload',
      headers: {
        'Content-Type': 'multipart/form-data; boundary=private-upload-test',
      },
    });
    outbound.on('error', () => {});
    outbound.write(
      '--private-upload-test\r\nContent-Disposition: form-data; name="files"; filename="test.png"\r\nContent-Type: image/png\r\n\r\n',
    );
    outbound.write(Buffer.alloc(4096));
    await vi.waitFor(async () => {
      expect((await entries()).staged).toHaveLength(1);
    });

    outbound.destroy();
    await vi.waitFor(async () => {
      expect(await entries()).toEqual({ staged: [], published: [] });
    });
    expect(scan).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
});

it('accepts exact byte limits for parsing and rejects an excess byte before scanning', async () => {
  const { upload } = fixture();
  const fullFile = Buffer.alloc(DOCUMENT_FILE_LIMIT);
  const halfFile = Buffer.alloc(DOCUMENT_FILE_LIMIT / 2);
  scan.mockResolvedValue(false);
  await upload()
    .field('metadata', '{}')
    .attach('files', fullFile, 'one.png')
    .attach('files', fullFile, 'two.png')
    .attach('files', halfFile, 'three.png')
    .expect(422);
  const stagedFile = scan.mock.calls[0]?.[0];
  expect(stagedFile).toEqual(expect.any(String));

  scan.mockClear();
  await upload()
    .field('metadata', '{}')
    .attach('files', Buffer.alloc(DOCUMENT_FILE_LIMIT + 1), 'one.png')
    .expect(413);
  await upload()
    .field('metadata', '{}')
    .attach('files', fullFile, 'one.png')
    .attach('files', fullFile, 'two.png')
    .attach('files', Buffer.alloc(halfFile.length + 1), 'three.png')
    .expect(413);
  expect(scan).not.toHaveBeenCalled();
  expect(await entries()).toEqual({ staged: [], published: [] });
}, 15_000);

it('fails closed on PDF validation outage and never releases a PDF preview', async () => {
  const { upload, storage } = fixture();
  const pdf = Buffer.from('%PDF-1.7\n%%EOF\n');
  await upload()
    .field('metadata', '{}')
    .attach('files', pdf, 'one.pdf')
    .expect(503, { code: 'DOCUMENT_VALIDATOR_UNAVAILABLE' });
  await upload()
    .field('metadata', '{}')
    .attach('files', Buffer.from('fake PDF'), 'one.pdf')
    .expect(422, { code: 'INVALID_DOCUMENT_FILE' });
  const response = await upload()
    .field('metadata', '{}')
    .attach('files', png, 'one.png')
    .expect(200);
  await expect(
    storage.read(response.body.files[0].key, 'application/pdf', true),
  ).rejects.toMatchObject({ status: 415, code: 'PREVIEW_UNAVAILABLE' });
});

it('blocks repository and overlapping public storage roots and disallows test injection in development', () => {
  const env = parseEnv({
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    LOG_LEVEL: 'silent',
    DOCUMENTS_ENABLED: 'true',
    DOCUMENTS_STORAGE_ROOT: resolve('var', 'private'),
  });
  expect(() => createDocumentStorage(env)).toThrow('overlaps');
  expect(() =>
    createDocumentStorage({
      ...env,
      DOCUMENTS_STORAGE_ROOT: root,
      STORAGE_ROOT: join(root, 'public'),
    }),
  ).toThrow('overlaps');
  expect(() =>
    createDocumentStorage({ ...env, DOCUMENTS_STORAGE_ROOT: root }, { scan }),
  ).toThrow('test environments');
});

it('recovery observes the grace period and checks each old object reference immediately before cleanup', async () => {
  const { upload, storage } = fixture();
  const response = await upload()
    .field('metadata', '{}')
    .attach('files', png, 'one.png')
    .attach('files', png, 'two.png')
    .expect(200);
  const [referenced, orphan] = response.body.files;
  const isReferenced = vi.fn(async (key: string) => key === referenced.key);
  await storage.recover(isReferenced);
  expect(isReferenced).not.toHaveBeenCalled();

  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
  await storage.recover(isReferenced);

  expect(isReferenced).toHaveBeenCalledWith(referenced.key);
  expect(isReferenced).toHaveBeenCalledWith(orphan.key);
  const existing = await stat(join(root, 'objects', referenced.key));
  expect(existing.isFile()).toBe(true);
  await expect(
    storage.read(orphan.key, 'image/png', false),
  ).rejects.toMatchObject({ status: 503 });
  await expect(
    storage.read('../private', 'image/png', false),
  ).rejects.toMatchObject({ status: 503 });
});
