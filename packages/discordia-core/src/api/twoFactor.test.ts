import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { getStoredSession, storeSession } from '../auth/authStorage';
import { classifyTwoFactorLoginError, looksLikeRecoveryCode } from '../auth/twoFactorErrors';
import { authApi, isMfaChallenge, MFA_REQUIRED_MESSAGE, MfaRequiredError } from './auth';
import { ApiError, setUnauthorizedHandler } from './client';
import { twoFactorApi } from './twoFactor';
import type { AuthSession, MfaChallenge } from '../types/auth';

const PROBLEMS = 'https://api.discordia.com/problems/';

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

const challenge: MfaChallenge = { mfa_required: true, mfa_token: 'mfa-token', expires_in: 300 };

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function problem(slug: string, status: number, headers: Record<string, string> = {}) {
  return json({ type: `${PROBLEMS}${slug}`, status, detail: `detalle ${slug}` }, status, headers);
}

function stubFetch(...responses: Response[]) {
  const fetch = vi.fn().mockImplementation(async () => {
    const next = responses.shift();
    if (!next) throw new Error('fetch sin respuesta preparada');
    return next;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('se esperaba un error');
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  setUnauthorizedHandler(null);
});

describe('authApi.loginWithPassword', () => {
  it('devuelve la sesión cuando la cuenta no tiene 2FA', async () => {
    const fetch = stubFetch(json(session));

    const response = await authApi.loginWithPassword({ email: 'ana@example.com', password: 'x' });

    expect(isMfaChallenge(response)).toBe(false);
    expect(response).toEqual(session);
    expect(fetch.mock.calls[0][0]).toBe('https://gateway.example/auth/login');
  });

  it('devuelve el desafío cuando la cuenta tiene 2FA', async () => {
    stubFetch(json(challenge));

    const response = await authApi.loginWithPassword({ email: 'ana@example.com', password: 'x' });

    expect(isMfaChallenge(response)).toBe(true);
    expect(response).toEqual(challenge);
  });
});

describe('authApi.login (compatibilidad: clientes sin 2FA, como mobile)', () => {
  it('sin 2FA sigue devolviendo la sesión', async () => {
    stubFetch(json(session));

    await expect(authApi.login({ email: 'ana@example.com', password: 'x' })).resolves.toEqual(
      session,
    );
  });

  it('con 2FA lanza un ApiError con un mensaje entendible, sin el mfa_token en el body', async () => {
    stubFetch(json(challenge));

    const error = await caught(authApi.login({ email: 'ana@example.com', password: 'x' }));

    expect(error).toBeInstanceOf(MfaRequiredError);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(MFA_REQUIRED_MESSAGE);
    expect((error as ApiError).body).toBeNull();
    expect((error as MfaRequiredError).challenge).toEqual(challenge);
  });
});

describe('authApi.loginTwoFactor', () => {
  it('manda mfa_token y code sin Authorization y devuelve la sesión con recovery_code_used', async () => {
    storeSession(session);
    const fetch = stubFetch(
      json({ ...session, recovery_code_used: true, recovery_codes_remaining: 7 }),
    );

    const response = await authApi.loginTwoFactor({ mfa_token: 'mfa-token', code: '123456' });

    expect(response.recovery_code_used).toBe(true);
    expect(response.recovery_codes_remaining).toBe(7);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://gateway.example/auth/login/2fa');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ mfa_token: 'mfa-token', code: '123456' });
    expect(new Headers(options.headers).has('authorization')).toBe(false);
  });

  it('un 401 (mfa-token-invalid) no dispara el refresh ni cierra la sesión', async () => {
    storeSession(session);
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    const fetch = stubFetch(problem('mfa-token-invalid', 401));

    const error = await caught(authApi.loginTwoFactor({ mfa_token: 'viejo', code: '123456' }));

    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).problemType).toBe('mfa-token-invalid');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh'))).toBe(false);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getStoredSession()).toEqual(session);
  });

  it('un 429 expone los segundos de Retry-After', async () => {
    stubFetch(problem('too-many-attempts', 429, { 'Retry-After': '240' }));

    const error = await caught(authApi.loginTwoFactor({ mfa_token: 't', code: '123456' }));

    expect((error as ApiError).retryAfterSeconds).toBe(240);
  });

  it('Retry-After como fecha HTTP se convierte a segundos; sin header es null', async () => {
    const inTwoMinutes = new Date(Date.now() + 120_000).toUTCString();
    stubFetch(
      problem('too-many-attempts', 429, { 'Retry-After': inTwoMinutes }),
      json({ detail: 'Demasiados intentos' }, 429),
    );

    const asDate = await caught(authApi.loginTwoFactor({ mfa_token: 't', code: '1' }));
    const missing = await caught(authApi.loginTwoFactor({ mfa_token: 't', code: '1' }));

    expect((asDate as ApiError).retryAfterSeconds).toBeGreaterThan(100);
    expect((asDate as ApiError).retryAfterSeconds).toBeLessThanOrEqual(120);
    expect((missing as ApiError).retryAfterSeconds).toBeNull();
    expect((missing as ApiError).problemType).toBeNull();
  });
});

describe('classifyTwoFactorLoginError', () => {
  it.each([
    ['invalid-mfa-code', 400, { kind: 'invalid-code' }],
    ['mfa-token-invalid', 401, { kind: 'mfa-token-invalid' }],
    ['account-suspended', 403, { kind: 'account-suspended', message: 'detalle account-suspended' }],
    ['too-many-attempts', 429, { kind: 'too-many-attempts', retryAfterSeconds: 60 }],
    ['temporarily-unavailable', 503, { kind: 'unavailable' }],
  ])('%s (%i)', async (slug, status, expected) => {
    stubFetch(problem(slug, status, status === 429 ? { 'Retry-After': '60' } : {}));

    const error = await caught(authApi.loginTwoFactor({ mfa_token: 't', code: '123456' }));

    expect(classifyTwoFactorLoginError(error)).toEqual(expected);
  });

  it('un error de red se puede reintentar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await caught(authApi.loginTwoFactor({ mfa_token: 't', code: '123456' }));

    expect(classifyTwoFactorLoginError(error)).toEqual({ kind: 'unavailable' });
  });
});

describe('twoFactorApi', () => {
  it('llama a cada endpoint con la sesión y el body del contrato', async () => {
    storeSession(session);
    const fetch = stubFetch(
      json({ otpauth_uri: 'otpauth://totp/Discordia:ana', secret: 'SECRET' }),
      json({ recovery_codes: ['AAAA-BBBB-CCCC-DDDD'] }),
      json({ recovery_codes: ['EEEE-FFFF-GGGG-HHHH'] }),
      new Response(null, { status: 204 }),
    );

    await expect(twoFactorApi.setup({ password: 'pw' })).resolves.toEqual({
      otpauth_uri: 'otpauth://totp/Discordia:ana',
      secret: 'SECRET',
    });
    await expect(twoFactorApi.confirm({ code: '123456' })).resolves.toEqual({
      recovery_codes: ['AAAA-BBBB-CCCC-DDDD'],
    });
    await expect(twoFactorApi.regenerateRecoveryCodes({ password: 'pw' })).resolves.toEqual({
      recovery_codes: ['EEEE-FFFF-GGGG-HHHH'],
    });
    await expect(twoFactorApi.disable({ password: 'pw' })).resolves.toBeUndefined();

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://gateway.example/auth/2fa/setup',
      'https://gateway.example/auth/2fa/confirm',
      'https://gateway.example/auth/2fa/recovery-codes',
      'https://gateway.example/auth/2fa/disable',
    ]);
    expect(fetch.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([
      { password: 'pw' },
      { code: '123456' },
      { password: 'pw' },
      { password: 'pw' },
    ]);
    for (const [, options] of fetch.mock.calls) {
      expect(options.method).toBe('POST');
      expect(new Headers(options.headers).get('authorization')).toBe('Bearer access');
    }
  });

  it('una contraseña incorrecta (403) no cierra la sesión', async () => {
    storeSession(session);
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    stubFetch(problem('invalid-password', 403));

    const error = await caught(twoFactorApi.disable({ password: 'mala' }));

    expect((error as ApiError).problemType).toBe('invalid-password');
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getStoredSession()).toEqual(session);
  });

  it('sin sesión falla sin llamar al backend', async () => {
    const fetch = stubFetch();

    expect(() => twoFactorApi.setup({ password: 'pw' })).toThrow(ApiError);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('looksLikeRecoveryCode', () => {
  it.each([
    ['ABCD-EFGH-JKMN-PQRS', true],
    ['abcdefghjkmnpqrs', true],
    ['ABCD EFGH JKMN PQRS', true],
    ['123456', false],
    ['ABCD-EFGH-JKMN', false],
  ])('%s → %s', (code, expected) => {
    expect(looksLikeRecoveryCode(code)).toBe(expected);
  });
});
