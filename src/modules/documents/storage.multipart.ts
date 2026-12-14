import busboy from 'busboy';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import { AppError } from '../../shared/errors/app-error.js';

export const DOCUMENT_FILE_LIMIT = 10 * 1024 * 1024;
export const DOCUMENT_BATCH_LIMIT = 25 * 1024 * 1024;
const metadataLimit = 16 * 1024;
const overheadLimit = 128 * 1024;
const bodyLimit = DOCUMENT_BATCH_LIMIT + metadataLimit + overheadLimit;
const extensions = new Map([
  ['application/pdf', /\.pdf$/i],
  ['image/jpeg', /\.jpe?g$/i],
  ['image/png', /\.png$/i],
]);
const rawEncodings = new Set(['7bit', '8bit', 'binary']);

export type StagedDocumentFile = {
  key: string;
  mediaType: string;
  bytes: number;
  digest: string;
};

export const invalidFile = () =>
  new AppError(
    422,
    'INVALID_DOCUMENT_FILE',
    'The document file could not be accepted',
  );

const invalidMultipart = () =>
  new AppError(400, 'INVALID_MULTIPART', 'Invalid document upload form');

const tooLarge = () =>
  new AppError(
    413,
    'PAYLOAD_TOO_LARGE',
    'Document upload exceeds the permitted size',
  );

const unsupportedType = () =>
  new AppError(
    415,
    'UNSUPPORTED_DOCUMENT_TYPE',
    'Upload must be PDF, JPEG or PNG',
  );

export const storageUnavailable = () =>
  new AppError(
    503,
    'DOCUMENT_STORAGE_UNAVAILABLE',
    'Private document storage is unavailable',
  );

export async function stageDocumentParts(req: Request, directory: string) {
  if (req.destroyed && !req.complete) throw invalidMultipart();
  if (!req.is('multipart/form-data')) throw unsupportedType();
  if (Number(req.get('Content-Length')) > bodyLimit) throw tooLarge();

  let parser: ReturnType<typeof busboy>;

  try {
    parser = busboy({
      headers: req.headers,
      limits: {
        fileSize: DOCUMENT_FILE_LIMIT + 1,
        fieldSize: metadataLimit + 1,
        files: 5,
        fields: 1,
        parts: 7,
      },
    });
  } catch {
    throw invalidMultipart();
  }

  let metadata: unknown;
  let metadataBytes = 0;
  let totalFileBytes = 0;
  let wireBytes = 0;
  let failure: AppError | undefined;
  const writes: Promise<StagedDocumentFile | undefined>[] = [];

  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      wireBytes += chunk.length;
      done(wireBytes > bodyLimit ? tooLarge() : null, chunk);
    },
  });

  function fail(error: AppError) {
    if (failure) return;
    failure = error;
    queueMicrotask(() => {
      req.unpipe(counter);
      counter.destroy();
      parser.destroy(error);
      if (!req.complete) {
        req.pause();
        req.res?.setHeader('Connection', 'close');
      }
    });
  }

  const abort = () => fail(invalidMultipart());
  const timeout = setTimeout(abort, 120_000).unref();
  const finished = new Promise<void>((resolve) => {
    parser.once('close', resolve);
    parser.on('error', abort);
    counter.on('error', (error) =>
      fail(error instanceof AppError ? error : invalidMultipart()),
    );
    req.once('aborted', abort).once('error', abort);
  });

  parser.on('field', (name, value, info) => {
    if (failure) return;
    metadataBytes = Buffer.byteLength(value);

    if (info.valueTruncated || metadataBytes > metadataLimit) {
      fail(tooLarge());
      return;
    }

    if (
      name !== 'metadata' ||
      info.nameTruncated ||
      !['text/plain', 'application/json'].includes(info.mimeType) ||
      !rawEncodings.has(info.encoding)
    ) {
      fail(invalidMultipart());
      return;
    }

    try {
      metadata = JSON.parse(value) as unknown;
    } catch {
      fail(invalidMultipart());
    }
  });

  parser.on('file', (name, stream, info) => {
    if (failure) {
      stream.resume();
      return;
    }

    const extension = extensions.get(info.mimeType);
    if (
      name !== 'files' ||
      !info.filename ||
      !rawEncodings.has(info.encoding) ||
      !extension?.test(info.filename)
    ) {
      stream.on('error', () => {});
      fail(name !== 'files' ? invalidMultipart() : unsupportedType());
      return;
    }

    const key = randomUUID();
    const hash = createHash('sha256');
    let bytes = 0;
    const measure = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        totalFileBytes += chunk.length;
        if (
          bytes > DOCUMENT_FILE_LIMIT ||
          totalFileBytes > DOCUMENT_BATCH_LIMIT
        ) {
          done(tooLarge());
          return;
        }

        hash.update(chunk);
        done(null, chunk);
      },
    });
    const output = createWriteStream(join(directory, key), {
      flags: 'wx',
      mode: 0o600,
      flush: true,
    });

    writes.push(
      pipeline(stream, measure, output)
        .then(() => {
          if (stream.truncated) throw tooLarge();
          if (bytes === 0) throw invalidFile();
          return {
            key,
            mediaType: info.mimeType,
            bytes,
            digest: hash.digest('hex'),
          };
        })
        .catch((error: unknown) => {
          fail(error instanceof AppError ? error : storageUnavailable());
          return undefined;
        }),
    );
  });

  parser.on('filesLimit', () => fail(tooLarge()));
  parser.on('fieldsLimit', abort);
  parser.on('partsLimit', () => fail(tooLarge()));

  try {
    req.pipe(counter).pipe(parser);
    await finished;
    const files = await Promise.all(writes);

    if (failure) throw failure;
    if (
      metadata === undefined ||
      metadata === null ||
      typeof metadata !== 'object' ||
      Array.isArray(metadata) ||
      !files.length
    )
      throw invalidMultipart();
    if (wireBytes - totalFileBytes - metadataBytes > overheadLimit)
      throw tooLarge();

    return {
      metadata,
      files: files.filter(
        (file): file is StagedDocumentFile => file !== undefined,
      ),
    };
  } finally {
    clearTimeout(timeout);
    req.off('aborted', abort).off('error', abort);
  }
}
