import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { boostsApi } from './api';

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

const authorizationOf = (call: unknown[]) =>
  new Headers((call[1] as RequestInit).headers).get('Authorization');

describe('boostsApi', () => {
  it('sends the session token on every request (gateway answers 401 without it)', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ serverId: 's1', data: { pricePoints: '100' } }),
    );
    await boostsApi.get('s1');
    await boostsApi.quote();
    await boostsApi.boost('s1');
    await boostsApi.withdraw('s1', 'b1');

    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      expect.stringMatching(/\/servers\/s1\/boosts$/),
      expect.stringMatching(/\/billing\/me\/boost-quote$/),
      expect.stringMatching(/\/servers\/s1\/boosts$/),
      expect.stringMatching(/\/servers\/s1\/boosts\/b1$/),
    ]);
    for (const call of fetchMock.mock.calls) {
      expect(authorizationOf(call)).toBe('Bearer access-token');
    }
    expect((fetchMock.mock.calls[2]![1] as RequestInit).method).toBe('POST');
    expect((fetchMock.mock.calls[3]![1] as RequestInit).method).toBe('DELETE');
  });

  it('renews an expired token and retries', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token inválido o expirado' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ access_token: 'new-token', refresh_token: 'r2', expires_in: 60 }),
      )
      .mockResolvedValueOnce(jsonResponse({ serverId: 's1', boostCount: 3 }));
    expect((await boostsApi.get('s1')).boostCount).toBe(3);
    expect(authorizationOf(fetchMock.mock.calls[2]!)).toBe('Bearer new-token');
  });

  it('without a session rejects (does not throw synchronously)', async () => {
    removeStoredSession();
    const pending = boostsApi.get('s1');
    await expect(pending).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
