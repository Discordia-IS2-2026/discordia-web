import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { AuthProvider } from './AuthProvider';
import { getStoredSession } from './authStorage';
import { RECOVERY_CODE_NOTICE_KEY } from './recoveryCodeNoticeStorage';
import { useAuth } from './useAuth';
import { useTwoFactorLogin } from './useTwoFactorLogin';
import type { StorageAdapter } from '../storage';
import type { AuthSession, SignInResult, TwoFactorLoginSession } from '../types/auth';

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(...responses: Response[]) {
  const fetch = vi.fn().mockImplementation(async () => responses.shift() ?? json({}, 500));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

let storage: StorageAdapter;
let auth: ReturnType<typeof useAuth> & ReturnType<typeof useTwoFactorLogin>;

function Probe() {
  auth = { ...useAuth(), ...useTwoFactorLogin() };
  return (
    <p>
      {auth.user ? `logueada:${auth.user.name}` : 'sin sesión'}
      {auth.recoveryCodeNotice
        ? ` aviso:${auth.recoveryCodeNotice.recoveryCodesRemaining}`
        : ' sin aviso'}
    </p>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

beforeEach(() => {
  storage = createMemoryStorage();
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage,
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('AuthProvider con 2FA', () => {
  it('signIn sin 2FA inicia sesión como antes', async () => {
    stubFetch(json(session));
    renderProvider();

    let result: SignInResult | undefined;
    await act(async () => {
      result = await auth.signIn({ email: 'ana@example.com', password: 'x' });
    });

    expect(result).toEqual({ status: 'authenticated' });
    expect(screen.getByText('logueada:Ana sin aviso')).toBeTruthy();
    expect(getStoredSession()).toEqual(session);
  });

  it('signIn con 2FA devuelve el desafío y todavía no guarda sesión', async () => {
    stubFetch(json({ mfa_required: true, mfa_token: 'mfa-token', expires_in: 300 }));
    renderProvider();

    let result: SignInResult | undefined;
    await act(async () => {
      result = await auth.signIn({ email: 'ana@example.com', password: 'x' });
    });

    expect(result).toEqual({ status: 'mfa_required', mfaToken: 'mfa-token', expiresIn: 300 });
    expect(screen.getByText('sin sesión sin aviso')).toBeTruthy();
    expect(getStoredSession()).toBeNull();
  });

  it('completeMfaLogin con TOTP guarda la sesión sin los campos del 2FA y sin aviso', async () => {
    const fetch = stubFetch(
      json({ ...session, recovery_code_used: false, recovery_codes_remaining: null }),
    );
    renderProvider();

    let response: TwoFactorLoginSession | undefined;
    await act(async () => {
      response = await auth.completeMfaLogin('mfa-token', '123456');
    });

    expect(response?.recovery_code_used).toBe(false);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      mfa_token: 'mfa-token',
      code: '123456',
    });
    expect(screen.getByText('logueada:Ana sin aviso')).toBeTruthy();
    expect(getStoredSession()).toEqual(session);
  });

  it('completeMfaLogin con un código de recuperación deja el aviso (CA4) hasta cerrarlo', async () => {
    stubFetch(json({ ...session, recovery_code_used: true, recovery_codes_remaining: 4 }));
    const { unmount } = renderProvider();

    await act(async () => {
      await auth.completeMfaLogin('mfa-token', 'ABCD-EFGH-JKMN-PQRS');
    });

    expect(screen.getByText('logueada:Ana aviso:4')).toBeTruthy();

    // Persistido: sigue después de recargar.
    unmount();
    renderProvider();
    expect(screen.getByText('logueada:Ana aviso:4')).toBeTruthy();

    act(() => auth.dismissRecoveryCodeNotice());
    expect(screen.getByText('logueada:Ana sin aviso')).toBeTruthy();
    expect(storage.getItem(RECOVERY_CODE_NOTICE_KEY)).toBeNull();
  });

  it('logout borra el aviso', async () => {
    stubFetch(
      json({ ...session, recovery_code_used: true, recovery_codes_remaining: 2 }),
      new Response(null, { status: 204 }),
    );
    renderProvider();
    await act(async () => {
      await auth.completeMfaLogin('mfa-token', 'ABCD-EFGH-JKMN-PQRS');
    });

    act(() => auth.logout());

    expect(screen.getByText('sin sesión sin aviso')).toBeTruthy();
    expect(storage.getItem(RECOVERY_CODE_NOTICE_KEY)).toBeNull();
  });

  it('un código incorrecto propaga el error y no inicia sesión', async () => {
    stubFetch(json({ type: 'https://api.discordia.com/problems/invalid-mfa-code' }, 400));
    renderProvider();

    let error: unknown;
    await act(async () => {
      error = await auth.completeMfaLogin('mfa-token', '000000').catch((caught) => caught);
    });

    expect(error).toMatchObject({ status: 400 });
    expect(screen.getByText('sin sesión sin aviso')).toBeTruthy();
    expect(getStoredSession()).toBeNull();
  });
});
