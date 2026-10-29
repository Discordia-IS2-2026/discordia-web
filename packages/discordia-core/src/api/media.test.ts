import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { removeStoredSession, storeSession } from '../auth/authStorage';
import { MEDIA_IMAGE_RULES, MediaUploadRejectedError, mediaApi, mediaUploadProblem } from './media';
import { serversApi } from './servers';

const presignResponse = (purpose: string) => ({
  upload_url: `https://storage.test/upload/${purpose}`,
  public_url: `https://storage.test/discordia-media/${purpose}/uuid.png`,
  object_key: `${purpose}/uuid.png`,
  expires_in_seconds: 300,
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  storeSession({
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    user: {
      id: 'me',
      name: 'Me',
      email: 'me@discordia.test',
      role: 'user',
      created_at: '2026-01-01T00:00:00.000Z',
    },
  } as Parameters<typeof storeSession>[0]);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  removeStoredSession();
});

const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));

describe('mediaApi', () => {
  it('presigns server_icon and server_banner, and presignAvatar keeps the avatar purpose', async () => {
    for (const purpose of ['server_icon', 'server_banner', 'avatar'] as const) {
      fetchMock.mockResolvedValueOnce(jsonResponse(presignResponse(purpose)));
    }
    await mediaApi.presign('server_icon', { contentType: 'image/png', sizeBytes: 10 });
    await mediaApi.presign('server_banner', { contentType: 'image/webp', sizeBytes: 20 });
    await mediaApi.presignAvatar({ contentType: 'image/jpeg', sizeBytes: 30 });

    expect(fetchMock.mock.calls.map((call) => [String(call[0]), bodyOf(call)])).toEqual([
      [
        expect.stringMatching(/\/media\/presign$/),
        { purpose: 'server_icon', content_type: 'image/png', size_bytes: 10 },
      ],
      [
        expect.stringMatching(/\/media\/presign$/),
        { purpose: 'server_banner', content_type: 'image/webp', size_bytes: 20 },
      ],
      [
        expect.stringMatching(/\/media\/presign$/),
        { purpose: 'avatar', content_type: 'image/jpeg', size_bytes: 30 },
      ],
    ]);
    const headers = new Headers((fetchMock.mock.calls[0]![1] as RequestInit).headers);
    expect(headers.get('Authorization')).toBe('Bearer access-token');
  });

  it('uploadImage presigns, PUTs the file with its type and returns the public URL', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(presignResponse('server_banner')))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const file = new Blob(['x'], { type: 'image/png' });

    const url = await mediaApi.uploadImage(
      'server_banner',
      { contentType: 'image/png', sizeBytes: 1 },
      file,
    );

    expect(url).toBe('https://storage.test/discordia-media/server_banner/uuid.png');
    const [uploadUrl, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(uploadUrl).toBe('https://storage.test/upload/server_banner');
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ 'Content-Type': 'image/png' });
    expect(init.body).toBe(file);
  });

  it('uploadImage rejects a wrong format or size before any request', async () => {
    await expect(
      mediaApi.uploadImage('server_icon', { contentType: 'image/gif', sizeBytes: 1 }, null),
    ).rejects.toBeInstanceOf(MediaUploadRejectedError);
    await expect(
      mediaApi.uploadImage(
        'server_banner',
        { contentType: 'image/png', sizeBytes: 5 * 1024 * 1024 + 1 },
        null,
      ),
    ).rejects.toThrow("El archivo supera el máximo de 5 MB permitido para 'server_banner'");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a failed PUT to the storage is a plain error', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(presignResponse('server_icon')))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(
      mediaApi.uploadImage('server_icon', { contentType: 'image/png', sizeBytes: 1 }, null),
    ).rejects.toThrow('No se pudo subir la imagen al almacenamiento.');
  });
});

describe('mediaUploadProblem', () => {
  it('uses the same messages and limits as discordia-media', () => {
    expect(mediaUploadProblem('server_icon', { contentType: 'image/gif', sizeBytes: 1 })).toBe(
      "Formato no soportado para 'server_icon'. Permitidos: image/jpeg, image/png, image/webp",
    );
    expect(
      mediaUploadProblem('server_banner', {
        contentType: 'image/webp',
        sizeBytes: 5 * 1024 * 1024,
      }),
    ).toBeNull();
    expect(
      mediaUploadProblem('avatar', { contentType: 'image/jpeg', sizeBytes: 5 * 1024 * 1024 + 1 }),
    ).toBe("El archivo supera el máximo de 5 MB permitido para 'avatar'");
    expect(MEDIA_IMAGE_RULES.server_banner).toEqual(MEDIA_IMAGE_RULES.server_icon);
  });
});

describe('serversApi.update', () => {
  it('PATCHes only the given fields and returns the saved server', async () => {
    const saved = {
      id: 's1',
      name: 'Renamed',
      iconUrl: null,
      bannerUrl: 'https://storage.test/discordia-media/server_banner/b.png',
      ownerId: 'me',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-10-29T15:00:00.000Z',
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(saved));

    await expect(
      serversApi.update('s 1', { name: 'Renamed', iconUrl: null, bannerUrl: saved.bannerUrl }),
    ).resolves.toEqual(saved);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/servers\/s%201$/);
    expect(init.method).toBe('PATCH');
    expect(bodyOf(fetchMock.mock.calls[0]!)).toEqual({
      name: 'Renamed',
      iconUrl: null,
      bannerUrl: saved.bannerUrl,
    });
  });

  it('surfaces the problem detail of a rejected edit', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: 400, detail: 'name must contain between 1 and 100 characters' }, 400),
    );
    await expect(serversApi.update('s1', { name: '' })).rejects.toMatchObject({
      status: 400,
      body: { detail: 'name must contain between 1 and 100 characters' },
    });
  });
});
