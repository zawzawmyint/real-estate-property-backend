import { constants, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { copyFile, lstat, mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Request } from 'express';
import type { Env } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { createLogger } from '../../shared/logger.js';
import {
  DOCUMENT_FILE_LIMIT,
  invalidFile,
  stageDocumentParts,
  storageUnavailable,
} from './storage.multipart.js';
import {
  documentPreview,
  inspectDocumentPdf,
  scanDocument,
  validateDocument,
} from './storage.validation.js';

const keyPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const stagePattern = /^upload-[a-zA-Z0-9]{6}$/;
const recoveryGraceMs = 24 * 60 * 60 * 1000;
const workspace = resolve(import.meta.dirname, '../../../..');

type Options = {
  scan?: (path: string) => Promise<boolean>;
};

function canonicalPath(path: string): string {
  try {
    return realpathSync.native(path);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    )
      throw error;

    const parent = dirname(path);
    if (parent === path) throw error;
    return join(canonicalPath(parent), relative(parent, path));
  }
}

function contains(parent: string, child: string) {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

function assertPrivateRoot(root: string, exclusions: string[]) {
  if (
    exclusions.some(
      (excluded) => contains(root, excluded) || contains(excluded, root),
    )
  )
    throw new Error(
      'Private document storage overlaps the workspace or public storage',
    );
}

function privateDirectory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const info = lstatSync(path);

  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (process.platform !== 'win32' && (info.mode & 0o077) !== 0)
  )
    throw new Error('Private document storage requires a restricted directory');
}

export function createDocumentStorage(env: Env, options: Options = {}) {
  const {
    DOCUMENTS_STORAGE_ROOT: configuredRoot,
    DOCUMENTS_CLAMSCAN_PATH: clamscan,
    DOCUMENTS_QPDF_PATH: qpdf,
  } = env;
  if (!env.DOCUMENTS_ENABLED || !configuredRoot || !isAbsolute(configuredRoot))
    throw new Error(
      'Enabled private document storage requires an absolute DOCUMENTS_STORAGE_ROOT',
    );

  if (options.scan && env.NODE_ENV !== 'test')
    throw new Error('Scanner substitution is restricted to test environments');

  for (const command of [clamscan, qpdf]) {
    if (command && !isAbsolute(command))
      throw new Error('Private document tool paths must be absolute');
  }

  const exclusions = [workspace, resolve(env.STORAGE_ROOT)];
  const root = canonicalPath(resolve(configuredRoot));
  assertPrivateRoot(resolve(configuredRoot), [
    ...exclusions,
    ...exclusions.map(canonicalPath),
  ]);
  assertPrivateRoot(root, [...exclusions, ...exclusions.map(canonicalPath)]);
  privateDirectory(root);

  const stagingRoot = join(root, 'staging');
  const objectRoot = join(root, 'objects');
  privateDirectory(stagingRoot);
  privateDirectory(objectRoot);

  const scan = options.scan ?? ((path: string) => scanDocument(clamscan, path));
  const logger = createLogger(env.LOG_LEVEL);
  const activeStages = new Set<string>();
  let activeUploads = 0;

  function objectPath(key: string) {
    if (!keyPattern.test(key)) throw storageUnavailable();
    return join(objectRoot, key);
  }

  async function remove(keys: string[]) {
    try {
      await Promise.all(
        keys.map((key) => rm(objectPath(key), { force: true })),
      );
    } catch {
      logger.error('Private document object cleanup failed');
      throw storageUnavailable();
    }
  }

  async function parse(req: Request) {
    if (activeUploads >= 4)
      throw new AppError(
        503,
        'DOCUMENT_STORAGE_BUSY',
        'Private document uploads are temporarily busy',
      );

    activeUploads += 1;
    const published: string[] = [];
    let stage: string | undefined;

    try {
      stage = await mkdtemp(join(stagingRoot, 'upload-'));
      activeStages.add(stage);
      const batch = await stageDocumentParts(req, stage);

      for (const file of batch.files) {
        const path = join(stage, file.key);
        let clean: boolean;
        try {
          clean = await scan(path);
        } catch {
          throw new AppError(
            503,
            'DOCUMENT_SCANNER_UNAVAILABLE',
            'Document scanning is unavailable',
          );
        }

        if (clean !== true) throw invalidFile();
        await validateDocument(path, file.mediaType, (path) =>
          inspectDocumentPdf(qpdf, path),
        );
      }

      if (req.res?.destroyed)
        throw new AppError(
          400,
          'INVALID_MULTIPART',
          'Document upload was interrupted',
        );

      for (const file of batch.files) {
        const path = objectPath(file.key);
        await copyFile(join(stage, file.key), path, constants.COPYFILE_EXCL);
        published.push(file.key);
        const object = await open(path, 'r+');
        try {
          await object.sync();
        } finally {
          await object.close();
        }
      }

      if (process.platform !== 'win32') {
        const directory = await open(objectRoot, 'r');
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      }

      return batch;
    } catch (error) {
      if (published.length) await remove(published);
      if (error instanceof AppError) throw error;
      logger.error('Private document staging or publication failed');
      throw storageUnavailable();
    } finally {
      if (stage) {
        try {
          await rm(stage, { force: true, recursive: true });
        } catch {
          logger.error('Private document stage cleanup failed');
        } finally {
          activeStages.delete(stage);
        }
      }
      activeUploads -= 1;
    }
  }

  async function read(key: string, mediaType: string, preview: boolean) {
    let data: Buffer;

    try {
      const path = objectPath(key);
      if (!(await lstat(path)).isFile()) throw storageUnavailable();
      const file = await open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );

      try {
        const info = await file.stat();
        if (!info.isFile() || info.size < 1 || info.size > DOCUMENT_FILE_LIMIT)
          throw storageUnavailable();

        data = Buffer.alloc(info.size);
        for (let offset = 0; offset < data.length;) {
          const { bytesRead } = await file.read(
            data,
            offset,
            data.length - offset,
            offset,
          );
          if (bytesRead === 0) throw storageUnavailable();
          offset += bytesRead;
        }
      } finally {
        await file.close();
      }
    } catch {
      logger.error('Private document object is missing or unreadable');
      throw storageUnavailable();
    }

    if (!preview) return { data, mediaType };

    return {
      data: await documentPreview(data, mediaType),
      mediaType: 'image/png',
    };
  }

  async function oldEnough(path: string, threshold: number) {
    try {
      const info = await lstat(path);
      return (
        !info.isSymbolicLink() &&
        info.mtimeMs < threshold &&
        info.ctimeMs < threshold
      );
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return false;
      throw error;
    }
  }

  async function recover(isReferenced: (key: string) => Promise<boolean>) {
    const threshold = Date.now() - recoveryGraceMs;
    for (const entry of await readdir(stagingRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !stagePattern.test(entry.name)) continue;
      const path = join(stagingRoot, entry.name);
      if (!activeStages.has(path) && (await oldEnough(path, threshold)))
        await rm(path, { force: true, recursive: true });
    }

    for (const entry of await readdir(objectRoot, { withFileTypes: true })) {
      if (!entry.isFile() || !keyPattern.test(entry.name)) continue;
      if (
        (await oldEnough(objectPath(entry.name), threshold)) &&
        !(await isReferenced(entry.name))
      )
        await remove([entry.name]);
    }
  }

  return { parse, remove, read, recover };
}
