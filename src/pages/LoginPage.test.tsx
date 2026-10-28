import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, configureDiscordia, createMemoryStorage, getStoredSession } from '@discordia/core';
import type { AuthSession } from '@discordia/core';

import { RecoveryCodeNotice } from '../components/RecoveryCodeNotice';
import { LoginPage } from './LoginPage';

const PROBLEMS = 'https://api.discordia.com/problems/';

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

const challenge = { mfa_required: true, mfa_token: 'mfa-token', expires_in: 300 };

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function problem(slug: string, status: number, detail = `detalle ${slug}`, headers = {}) {
  return json({ type: `${PROBLEMS}${slug}`, status, detail }, status, headers);
}

type Reply = Response | Error;

function stubFetch(...replies: Reply[]) {
  const fetch = vi.fn().mockImplementation(async () => {
    const next = replies.shift();
    if (!next) throw new Error('fetch sin respuesta preparada');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function renderLogin() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/app"
            element={
              <>
                <h1>Dentro de la app</h1>
                <RecoveryCodeNotice />
              </>
            }
          />
          <Route path="/settings/security" element={<h1>Seguridad</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

async function submitCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
  await user.type(screen.getByLabelText('Contraseña'), 'Abcdefg1');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

async function reachCodeStep(user: ReturnType<typeof userEvent.setup>) {
  await submitCredentials(user);
  return screen.findByRole('heading', { name: 'Verificación en dos pasos' });
}

function body(fetch: ReturnType<typeof stubFetch>, call: number) {
  return JSON.parse(fetch.mock.calls[call][1].body);
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage sin 2FA', () => {
  it('entra directo como antes', async () => {
    const user = userEvent.setup();
    const fetch = stubFetch(json(session));
    renderLogin();

    await submitCredentials(user);

    expect(await screen.findByRole('heading', { name: 'Dentro de la app' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(body(fetch, 0)).toEqual({ email: 'ana@example.com', password: 'Abcdefg1' });
    expect(getStoredSession()).toEqual(session);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('las credenciales incorrectas muestran el mensaje del backend', async () => {
    const user = userEvent.setup();
    stubFetch(problem('invalid-credentials', 401, 'Email o contraseña incorrectos.'));
    renderLogin();

    await submitCredentials(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos.');
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });
});

describe('LoginPage con 2FA', () => {
  it('con mfa_required pasa al paso del código, sin guardar sesión', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge));
    renderLogin();

    await reachCodeStep(user);

    const input = screen.getByLabelText('Código de verificación');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    expect(getStoredSession()).toBeNull();
  });

  it('login completo con TOTP', async () => {
    const user = userEvent.setup();
    const fetch = stubFetch(
      json(challenge),
      json({ ...session, recovery_code_used: false, recovery_codes_remaining: null }),
    );
    renderLogin();
    await reachCodeStep(user);

    // Solo dígitos, hasta 6.
    await user.type(screen.getByLabelText('Código de verificación'), '12a34567');
    expect(screen.getByLabelText('Código de verificación')).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('heading', { name: 'Dentro de la app' })).toBeInTheDocument();
    expect(fetch.mock.calls[1][0]).toBe('https://gateway.example/auth/login/2fa');
    expect(body(fetch, 1)).toEqual({ mfa_token: 'mfa-token', code: '123456' });
    expect(new Headers(fetch.mock.calls[1][1].headers).has('authorization')).toBe(false);
    expect(getStoredSession()).toEqual(session);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras verifica', async () => {
    const user = userEvent.setup();
    let resolve!: (response: Response) => void;
    stubFetch(json(challenge));
    renderLogin();
    await reachCodeStep(user);
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((res) => (resolve = res)));

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(screen.getByRole('button', { name: 'Verificando...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Volver al inicio de sesión' })).toBeDisabled();
    resolve(json({ ...session, recovery_code_used: false, recovery_codes_remaining: null }));
    expect(await screen.findByRole('heading', { name: 'Dentro de la app' })).toBeInTheDocument();
  });

  it('cambia a código de recuperación y vuelve a la app autenticadora', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge));
    renderLogin();
    await reachCodeStep(user);

    await user.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    const recovery = screen.getByLabelText('Código de recuperación');
    expect(recovery).toHaveFocus();
    expect(recovery).toHaveAttribute('placeholder', 'XXXX-XXXX-XXXX-XXXX');
    await user.type(recovery, 'abcd-efgh-jkmn-pqrs');
    expect(recovery).toHaveValue('ABCD-EFGH-JKMN-PQRS');
    expect(screen.getByRole('button', { name: 'Verificar' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Volver a usar la app autenticadora' }));
    expect(screen.getByLabelText('Código de verificación')).toHaveValue('');
  });

  it('CA4: con un código de recuperación entra y deja un aviso con los que quedan', async () => {
    const user = userEvent.setup();
    const fetch = stubFetch(
      json(challenge),
      json({ ...session, recovery_code_used: true, recovery_codes_remaining: 7 }),
    );
    renderLogin();
    await reachCodeStep(user);

    await user.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await user.type(screen.getByLabelText('Código de recuperación'), 'ABCD-EFGH-JKMN-PQRS');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('heading', { name: 'Dentro de la app' })).toBeInTheDocument();
    expect(body(fetch, 1)).toEqual({ mfa_token: 'mfa-token', code: 'ABCD-EFGH-JKMN-PQRS' });
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(
      'Usaste un código de recuperación. Te quedan 7. Te recomendamos generar códigos nuevos.',
    );

    // No se cierra solo; el link lleva a la seguridad de la cuenta y lo descarta.
    await user.click(screen.getByRole('link', { name: 'Ir a la seguridad de la cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Seguridad' })).toBeInTheDocument();
  });

  it('CA4: el aviso se cierra con el botón', async () => {
    const user = userEvent.setup();
    stubFetch(
      json(challenge),
      json({ ...session, recovery_code_used: true, recovery_codes_remaining: 1 }),
    );
    renderLogin();
    await reachCodeStep(user);
    await user.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await user.type(screen.getByLabelText('Código de recuperación'), 'ABCD-EFGH-JKMN-PQRS');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Te queda 1.');
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('400: código incorrecto, sigue en el paso del código', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge), problem('invalid-mfa-code', 400));
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '000000');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Código incorrecto o vencido. Probá con el código actual de tu app.',
    );
    expect(screen.getByLabelText('Código de verificación')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeInTheDocument();
    expect(getStoredSession()).toBeNull();
  });

  it('401 mfa-token-invalid: vuelve al email y contraseña con el aviso', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge), problem('mfa-token-invalid', 401));
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(
      await screen.findByRole('heading', { name: 'Te damos la bienvenida de nuevo' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'La verificación ya no es válida. Ingresá tu email y contraseña de nuevo.',
    );
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('ana@example.com');
    expect(screen.getByLabelText('Contraseña')).toHaveValue('');
  });

  it.each([
    ['240', 'Demasiados intentos. Probá de nuevo en 4 minutos.'],
    ['30', 'Demasiados intentos. Probá de nuevo en 1 minuto.'],
  ])('429 con Retry-After %s muestra la espera', async (retryAfter, message) => {
    const user = userEvent.setup();
    stubFetch(
      json(challenge),
      problem('too-many-attempts', 429, 'Demasiados intentos', { 'Retry-After': retryAfter }),
    );
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('429 sin Retry-After (límite del gateway) pide esperar unos minutos', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge), json({ detail: 'Demasiados intentos' }, 429));
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Demasiados intentos. Probá de nuevo en unos minutos.',
    );
  });

  it('403 cuenta suspendida: el mismo mensaje que el login', async () => {
    const user = userEvent.setup();
    const suspended =
      'Tu cuenta está suspendida. Comunicate con el staff de la plataforma.';
    stubFetch(json(challenge), problem('account-suspended', 403, suspended));
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(suspended);
    expect(getStoredSession()).toBeNull();
  });

  it.each([
    ['503', () => problem('temporarily-unavailable', 503)],
    ['un error de red', () => new TypeError('Failed to fetch')],
  ])('%s: muestra el error con Reintentar, que vuelve a mandar el código', async (_, failure) => {
    const user = userEvent.setup();
    const fetch = stubFetch(
      json(challenge),
      failure(),
      json({ ...session, recovery_code_used: false, recovery_codes_remaining: null }),
    );
    renderLogin();
    await reachCodeStep(user);

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos verificar el código. Revisá tu conexión e intentá de nuevo.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Dentro de la app' })).toBeInTheDocument();
    expect(body(fetch, 2)).toEqual({ mfa_token: 'mfa-token', code: '123456' });
  });

  it('el botón de volver regresa al inicio de sesión sin errores', async () => {
    const user = userEvent.setup();
    stubFetch(json(challenge));
    renderLogin();
    await reachCodeStep(user);

    await user.click(screen.getByRole('button', { name: 'Volver al inicio de sesión' }));

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Te damos la bienvenida de nuevo' }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
