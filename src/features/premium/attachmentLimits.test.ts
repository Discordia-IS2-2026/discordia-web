import { describe, expect, it } from 'vitest';

import {
  attachmentLimitBytes,
  checkAttachments,
  PREMIUM_ATTACHMENT_MAX_BYTES,
  STANDARD_ATTACHMENT_MAX_BYTES,
} from './attachmentLimits';

const MB = 1024 * 1024;
/** File con `size` falso: no hace falta reservar 50 MB en memoria. */
const fakeFile = (name: string, size: number) => {
  const file = new File(['x'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('límite de adjuntos', () => {
  it('10 MB estándar y 50 MB con Premium', () => {
    expect(attachmentLimitBytes(false)).toBe(10 * MB);
    expect(attachmentLimitBytes(true)).toBe(50 * MB);
  });

  it('acepta exactamente el límite', () => {
    expect(checkAttachments([fakeFile('a.pdf', STANDARD_ATTACHMENT_MAX_BYTES)], false)).toEqual({
      ok: true,
    });
    expect(checkAttachments([fakeFile('a.pdf', PREMIUM_ATTACHMENT_MAX_BYTES)], true)).toEqual({
      ok: true,
    });
  });

  it('sin Premium, un archivo de 10 a 50 MB pide Premium', () => {
    const big = fakeFile('video.pdf', 10 * MB + 1);
    expect(checkAttachments([big], false)).toEqual({
      ok: false,
      reason: 'needs-premium',
      file: big,
      limitBytes: 10 * MB,
    });
  });

  it('con Premium ese mismo archivo pasa', () => {
    expect(checkAttachments([fakeFile('video.pdf', 30 * MB)], true)).toEqual({ ok: true });
  });

  it('más de 50 MB no entra ni con Premium', () => {
    const huge = fakeFile('huge.pdf', 50 * MB + 1);
    expect(checkAttachments([huge], false)).toMatchObject({ ok: false, reason: 'too-large' });
    expect(checkAttachments([huge], true)).toMatchObject({
      ok: false,
      reason: 'too-large',
      limitBytes: 50 * MB,
    });
  });

  it('informa el primer archivo que se pasa', () => {
    const small = fakeFile('ok.pdf', MB);
    const big = fakeFile('grande.pdf', 20 * MB);
    expect(checkAttachments([small, big], false)).toMatchObject({ file: big });
  });
});
