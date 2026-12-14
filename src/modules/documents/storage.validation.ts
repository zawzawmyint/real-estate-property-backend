import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { AppError } from '../../shared/errors/app-error.js';
import { invalidFile } from './storage.multipart.js';

const imagePixels = 25_000_000;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const activePdfNames = new Set([
  '/A',
  '/AA',
  '/AcroForm',
  '/Annots',
  '/Collection',
  '/EF',
  '/EmbeddedFile',
  '/EmbeddedFiles',
  '/Encrypt',
  '/F',
  '/Filespec',
  '/GoToR',
  '/GoToE',
  '/ImportData',
  '/JavaScript',
  '/JS',
  '/Launch',
  '/Movie',
  '/OpenAction',
  '/PI',
  '/Rendition',
  '/RichMedia',
  '/Sound',
  '/SubmitForm',
  '/URI',
  '/XFA',
  '/3D',
]);

function validatorUnavailable() {
  return new AppError(
    503,
    'DOCUMENT_VALIDATOR_UNAVAILABLE',
    'Document validation is unavailable',
  );
}

function scannerUnavailable() {
  return new AppError(
    503,
    'DOCUMENT_SCANNER_UNAVAILABLE',
    'Document scanning is unavailable',
  );
}

function exitCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error
    ? error.code
    : undefined;
}

function execute(command: string, args: string[], maxBuffer: number) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      command,
      args,
      { maxBuffer, timeout: 30_000, killSignal: 'SIGKILL', windowsHide: true },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
}

export async function scanDocument(clamscan: string | undefined, path: string) {
  if (!clamscan) throw scannerUnavailable();

  try {
    const verdict = await execute(
      clamscan,
      [
        '--no-summary',
        '--alert-encrypted=yes',
        '--alert-exceeds-max=yes',
        '--max-scansize=100M',
        '--max-filesize=20M',
        path,
      ],
      64 * 1024,
    );
    // A successful process without an explicit clean verdict can mean no file was scanned.
    if (verdict.trimEnd() !== `${path}: OK`) throw scannerUnavailable();
    return true;
  } catch (error) {
    if (exitCode(error) === 1) return false;
    throw scannerUnavailable();
  }
}

function containsActivePdfObjects(root: unknown) {
  const stack = [root];

  while (stack.length) {
    const node = stack.pop();
    if (typeof node === 'string' && activePdfNames.has(node)) return true;
    if (node === null || typeof node !== 'object') continue;

    for (const [key, value] of Object.entries(node)) {
      if (activePdfNames.has(key)) return true;
      stack.push(value);
    }
  }

  return false;
}

export async function inspectDocumentPdf(
  qpdf: string | undefined,
  path: string,
) {
  if (!qpdf) throw validatorUnavailable();

  let data: unknown;
  try {
    await execute(qpdf, ['--check', path], 128 * 1024);
    const output = await execute(
      qpdf,
      [
        '--json=2',
        '--json-key=qpdf',
        '--json-key=encrypt',
        '--json-stream-data=none',
        path,
      ],
      16 * 1024 * 1024,
    );
    data = JSON.parse(output) as unknown;
  } catch (error) {
    if (
      [2, 3, 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(
        exitCode(error) as string | number,
      )
    )
      throw invalidFile();
    throw validatorUnavailable();
  }

  if (
    !data ||
    typeof data !== 'object' ||
    !('qpdf' in data) ||
    !Array.isArray(data.qpdf) ||
    data.qpdf.length !== 2 ||
    !('encrypt' in data) ||
    !data.encrypt ||
    typeof data.encrypt !== 'object' ||
    !('encrypted' in data.encrypt)
  )
    throw validatorUnavailable();

  if (data.encrypt.encrypted !== false || containsActivePdfObjects(data.qpdf))
    throw invalidFile();
}

function isStaticPng(bytes: Buffer) {
  if (!bytes.subarray(0, 8).equals(pngSignature)) return false;

  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    if (length > bytes.length - offset - 12) return false;

    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') return false;
    if (type === 'IEND') return length === 0 && offset + 12 === bytes.length;
    offset += length + 12;
  }

  return false;
}

export async function documentPreview(bytes: Buffer, mediaType: string) {
  if (mediaType === 'application/pdf')
    throw new AppError(
      415,
      'PREVIEW_UNAVAILABLE',
      'Download this document to view it',
    );

  const isPng = mediaType === 'image/png';
  const image = sharp(bytes, {
    limitInputPixels: imagePixels,
    failOn: 'warning',
  });

  try {
    const hasExpectedStructure = isPng
      ? isStaticPng(bytes)
      : bytes.length >= 4 &&
        bytes.readUInt16BE(0) === 0xffd8 &&
        bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
    const metadata = await image.metadata();
    if (
      !hasExpectedStructure ||
      metadata.format !== (isPng ? 'png' : 'jpeg') ||
      (metadata.pages ?? 1) !== 1
    )
      throw invalidFile();

    return await image
      .autoOrient()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    throw invalidFile();
  }
}

export async function validateDocument(
  path: string,
  mediaType: string,
  inspectPdf: (path: string) => Promise<void>,
) {
  const bytes = await readFile(path);

  if (mediaType === 'application/pdf') {
    if (
      !/^%PDF-(?:1\.[0-7]|2\.0)[\n\r]/.test(
        bytes.subarray(0, 12).toString('ascii'),
      ) ||
      !/%%EOF[\r\n\t ]*$/.test(bytes.subarray(-1024).toString('ascii'))
    )
      throw invalidFile();
    await inspectPdf(path);
    return;
  }

  await documentPreview(bytes, mediaType);
}
