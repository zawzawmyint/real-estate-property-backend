import { expect, it, vi } from 'vitest';
import {
  inspectDocumentPdf,
  scanDocument,
} from '../src/modules/documents/storage.validation.js';

const { responses, commands } = vi.hoisted(() => ({
  responses: [] as (string | Error)[],
  commands: [] as { binary: string; args: string[] }[],
}));

vi.mock('node:child_process', () => ({
  execFile(
    binary: string,
    args: string[],
    _options: unknown,
    callback: (error: Error | null, stdout?: string) => void,
  ) {
    commands.push({ binary, args });
    const response = responses.shift();
    if (response instanceof Error) callback(response);
    else callback(null, response ?? '');
  },
}));

const key = '/private/opaque-object';
const qpdf = (options: { encrypted?: boolean; objects?: object } = {}) =>
  JSON.stringify({
    qpdf: [
      { jsonversion: 2 },
      options.objects ?? { 'obj:1 0 R': { value: { '/Type': '/Catalog' } } },
    ],
    encrypt: { encrypted: options.encrypted ?? false },
  });

it('accepts a successful explicit clean scan and rejects a non-verdict', async () => {
  responses.push(`${key}: OK\n`, '');
  await expect(scanDocument('/tools/clamscan', key)).resolves.toBe(true);
  await expect(scanDocument('/tools/clamscan', key)).rejects.toMatchObject({
    status: 503,
  });
  expect(commands[0]).toMatchObject({
    binary: '/tools/clamscan',
    args: expect.arrayContaining([
      '--alert-exceeds-max=yes',
      '--alert-encrypted=yes',
      key,
    ]),
  });
});

it('distinguishes scanner rejection from scanner failure', async () => {
  responses.push(Object.assign(new Error('test rejection'), { code: 1 }));
  responses.push(Object.assign(new Error('test outage'), { code: 2 }));
  await expect(scanDocument('/tools/clamscan', key)).resolves.toBe(false);
  await expect(scanDocument('/tools/clamscan', key)).rejects.toMatchObject({
    status: 503,
  });
});

it('requires structural checks and rejects encrypted, active or malformed PDF documents', async () => {
  responses.push('checked', qpdf(), 'checked', qpdf({ encrypted: true }));
  responses.push(
    'checked',
    qpdf({
      objects: { 'obj:2 0 R': { value: { '/OpenAction': '3 0 R' } } },
    }),
  );
  responses.push(
    Object.assign(new Error('test malformed PDF'), { code: 3 }),
    'checked',
    '{}',
  );

  await expect(inspectDocumentPdf('/tools/qpdf', key)).resolves.toBeUndefined();
  await expect(inspectDocumentPdf('/tools/qpdf', key)).rejects.toMatchObject({
    status: 422,
  });
  await expect(inspectDocumentPdf('/tools/qpdf', key)).rejects.toMatchObject({
    status: 422,
  });
  await expect(inspectDocumentPdf('/tools/qpdf', key)).rejects.toMatchObject({
    status: 422,
  });
  await expect(inspectDocumentPdf('/tools/qpdf', key)).rejects.toMatchObject({
    status: 503,
  });
  expect(commands).toContainEqual({
    binary: '/tools/qpdf',
    args: ['--check', key],
  });
});
