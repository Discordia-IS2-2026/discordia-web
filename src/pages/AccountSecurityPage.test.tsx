import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuthProvider,
  configureDiscordia,
  createMemoryStorage,
  getStoredSession,
  storeSession,
} from '@discordia/core';
import type { AuthSession, StorageAdapter } from '@discordia/core';

import { RecoveryCodeNotice } from '../components/RecoveryCodeNotice';
import { TestPointerEvent } from '../test/pointerEvents';
import { AccountSecurityPage } from './AccountSecurityPage';

const PROBLEMS = 'https://api.discordia.com/problems/';
const PASSWORD = 'Abcdefg1';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const OTPAUTH = `otpauth://totp/Discordia:ana%40example.com?secret=${SECRET}&issuer=Discordia`;
const CODES = Array.from({ length: 10 }, (_, i) => `AAAA-BBBB-CCCC-${String(i).padStart(4, '2')}`);
const NEW_CODES = Array.from({ length: 10 }, (_, i) => `ZZZZ-YYYY-XXXX-${String(i).padStart(4, '3')}`);

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

type Reply = Response | Error;

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function problem(slug: string, status: number, detail = `detalle ${slug}`, headers = {}) {
  return json({ type: `${PROBLEMS}${slug}`, status, detail }, status, headers);
}

/** Sin `hasPassword`, como un backend anterior a has_password: sin el campo. */
function me(twoFactorEnabled: boolean, hasPassword?: boolean) {
  return json({
    ...session.user,
    bio: null,
    avatar_url: null,
    two_factor_enabled: twoFactorEnabled,
    ...(hasPassword === undefined ? {} : { has_password: hasPassword }),
  });
}

/** Backend falso: una cola de respuestas por path; /users/me responde según `enabled`. */
function fakeBackend(
  enabled: boolean,
  replies: Record<string, Reply[]> = {},
  { hasPassword }: { hasPassword?: boolean } = {},
) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
    const path = new URL(url).pathname;
    const queue = replies[path];
    if (queue?.length) {
      const next = queue.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }
    if (path === '/users/me') return me(enabled, hasPassword);
    // Spotify sin configurar: la tarjeta de conexión no se muestra (tiene sus propios tests).
    if (path === '/users/connections') return json({ spotify_enabled: false, connections: [] });
    throw new Error(`fetch inesperado: ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  const calls = (path: string) =>
    fetch.mock.calls
      .filter(([url]) => new URL(url).pathname === path)
      .map(([, init]) => ({
        body: init?.body ? JSON.parse(init.body as string) : undefined,
        authorization: new Headers(init?.headers).get('authorization'),
      }));
  return { fetch, calls };
}

let storage: StorageAdapter;
const { createObjectURL: originalCreateObjectURL, revokeObjectURL: originalRevokeObjectURL } = URL;

function renderPage() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/settings/security']}>
        <RecoveryCodeNotice />
        <AccountSecurityPage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

const dialog = () => screen.getByRole('dialog');

async function typePassword(user: ReturnType<typeof userEvent.setup>, password = PASSWORD) {
  await user.type(within(dialog()).getByLabelText('Contraseña'), password);
}

async function startEnable(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Activar' }));
  await typePassword(user);
  await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));
  return screen.findByRole('heading', { name: 'Escaneá el código QR' });
}

async function enableUntilCodes(user: ReturnType<typeof userEvent.setup>) {
  await startEnable(user);
  await user.type(screen.getByLabelText('Código de 6 dígitos de la app'), '123456');
  await user.click(within(dialog()).getByRole('button', { name: 'Activar' }));
  return screen.findByRole('heading', { name: 'Guardá tus códigos de recuperación' });
}

/** Clic en el fondo del <dialog>: fuera de su caja (en jsdom mide 0, así que negativo). */
function backdropClick() {
  const backdrop = screen.getByRole('dialog');
  const point = { pointerId: 1, button: 0, clientX: -10, clientY: -10 };
  fireEvent.pointerDown(backdrop, point);
  fireEvent.pointerUp(backdrop, point);
  fireEvent.click(backdrop, point);
}

beforeEach(() => {
  storage = createMemoryStorage();
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage,
  });
  storeSession(session);
  vi.stubGlobal('PointerEvent', TestPointerEvent);
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('estado', () => {
  it('sin 2FA muestra "Activar"', async () => {
    const { calls } = fakeBackend(false);
    renderPage();

    expect(await screen.findByRole('button', { name: 'Activar' })).toBeInTheDocument();
    expect(screen.getByText('Desactivada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument();
    expect(calls('/users/me')[0].authorization).toBe('Bearer access');
  });

  it('con 2FA muestra "Generar códigos nuevos" y "Desactivar"', async () => {
    fakeBackend(true);
    renderPage();

    expect(await screen.findByRole('button', { name: 'Generar códigos nuevos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desactivar' })).toBeInTheDocument();
    expect(screen.getByText('Activada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activar' })).not.toBeInTheDocument();
  });

  it('si /users/me falla deja reintentar', async () => {
    const user = userEvent.setup();
    fakeBackend(false, { '/users/me': [problem('temporarily-unavailable', 503)] });
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cargar la seguridad de tu cuenta.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Activar' })).toBeInTheDocument();
  });
});

describe('activar (CA1)', () => {
  it('contraseña → QR y clave → código → 10 códigos → "Ya los guardé" → activa', async () => {
    const user = userEvent.setup();
    const { calls } = fakeBackend(false, {
      '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })],
      '/auth/2fa/confirm': [json({ recovery_codes: CODES })],
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    expect(screen.getByText('Paso 1 de 3')).toBeInTheDocument();
    expect(within(dialog()).getByLabelText('Contraseña')).toHaveFocus();
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));

    const scanHeading = await screen.findByRole('heading', { name: 'Escaneá el código QR' });
    expect(scanHeading).toHaveFocus();
    expect(screen.getByText('Paso 2 de 3')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Escaneá el código con tu app autenticadora (por ejemplo, Google Authenticator).',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Código QR para agregar tu cuenta de Discordia a la app autenticadora',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Clave para cargar a mano')).toHaveTextContent(
      'JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP',
    );

    const codeInput = screen.getByLabelText('Código de 6 dígitos de la app');
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');
    await user.type(codeInput, '12a3456');
    expect(codeInput).toHaveValue('123456');
    await user.click(within(dialog()).getByRole('button', { name: 'Activar' }));

    const codesHeading = await screen.findByRole('heading', {
      name: 'Guardá tus códigos de recuperación',
    });
    expect(codesHeading).toHaveFocus();
    expect(screen.getByText('Paso 3 de 3')).toBeInTheDocument();
    expect(
      screen.getByText('Guardalos en un lugar seguro: no se van a volver a mostrar.'),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Códigos de recuperación' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(CODES);

    await user.click(screen.getByRole('button', { name: 'Ya los guardé' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Activada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar códigos nuevos' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Activaste la verificación en dos pasos.');
    expect(calls('/auth/2fa/setup')).toEqual([
      { body: { password: PASSWORD }, authorization: 'Bearer access' },
    ]);
    expect(calls('/auth/2fa/confirm')).toEqual([
      { body: { code: '123456' }, authorization: 'Bearer access' },
    ]);
  });

  it('copia la clave', async () => {
    const user = userEvent.setup();
    fakeBackend(false, { '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })] });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderPage();
    await startEnable(user);

    await user.click(within(dialog()).getByRole('button', { name: 'Copiar' }));

    expect(writeText).toHaveBeenCalledWith(SECRET);
    expect(await within(dialog()).findByRole('status')).toHaveTextContent('Clave copiada.');
  });

  it('código incorrecto: muestra el mensaje y sigue en el paso del código', async () => {
    const user = userEvent.setup();
    fakeBackend(false, {
      '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })],
      '/auth/2fa/confirm': [problem('invalid-mfa-code', 400)],
    });
    renderPage();
    await startEnable(user);

    await user.type(screen.getByLabelText('Código de 6 dígitos de la app'), '000000');
    await user.click(within(dialog()).getByRole('button', { name: 'Activar' }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      'Código incorrecto o vencido. Probá con el código actual de tu app.',
    );
    expect(screen.getByRole('heading', { name: 'Escaneá el código QR' })).toBeInTheDocument();
    expect(screen.getByLabelText('Código de 6 dígitos de la app')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('setup vencido (409): vuelve al paso de la contraseña con el mensaje del backend', async () => {
    const user = userEvent.setup();
    const expired = 'La activación venció. Empezá de nuevo.';
    fakeBackend(false, {
      '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })],
      '/auth/2fa/confirm': [problem('mfa-setup-not-pending', 409, expired)],
    });
    renderPage();
    await startEnable(user);

    await user.type(screen.getByLabelText('Código de 6 dígitos de la app'), '123456');
    await user.click(within(dialog()).getByRole('button', { name: 'Activar' }));

    expect(
      await screen.findByRole('heading', { name: 'Activar la verificación en dos pasos' }),
    ).toBeInTheDocument();
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(expired);
    expect(within(dialog()).getByLabelText('Contraseña')).toHaveFocus();
    expect(within(dialog()).getByLabelText('Contraseña')).toHaveValue('');
  });

  it('copiar todos y descargar los códigos', async () => {
    const user = userEvent.setup();
    fakeBackend(false, {
      '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })],
      '/auth/2fa/confirm': [json({ recovery_codes: CODES })],
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    let downloaded: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => {
      downloaded = blob;
      return 'blob:codigos';
    });
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {});
    renderPage();
    await enableUntilCodes(user);

    await user.click(screen.getByRole('button', { name: 'Copiar todos' }));
    expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
    expect(await within(dialog()).findByRole('status')).toHaveTextContent('Códigos copiados.');

    await user.click(screen.getByRole('button', { name: 'Descargar' }));
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toMatch(/^discordia-codigos-de-recuperacion-\d{4}-\d{2}-\d{2}\.txt$/);
    expect(link.href).toBe('blob:codigos');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:codigos');
    const text = await downloaded!.text();
    const lines = text.split('\n');
    expect(lines[0]).toBe('Discordia - Códigos de recuperación de la verificación en dos pasos');
    expect(lines[1]).toBe('Cuenta: ana@example.com');
    expect(lines[2]).toMatch(/^Generados el \d{1,2} de \p{L}+ de \d{4}$/u);
    expect(text).toContain('no se van a volver a mostrar');
    for (const code of CODES) expect(lines).toContain(code);
  });

  it('el paso de los códigos no se cierra con Escape ni clic afuera sin confirmar', async () => {
    const user = userEvent.setup();
    fakeBackend(false, {
      '/auth/2fa/setup': [json({ otpauth_uri: OTPAUTH, secret: SECRET })],
      '/auth/2fa/confirm': [json({ recovery_codes: CODES })],
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();
    await enableUntilCodes(user);

    await user.keyboard('{Escape}');
    backdropClick();

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledWith(
      '¿Ya guardaste los códigos de recuperación? No se van a volver a mostrar.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    confirm.mockReturnValue(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Ya estaba activo desde el confirm.
    expect(screen.getByText('Activada')).toBeInTheDocument();
  });

  it('los pasos anteriores se cierran con Escape sin preguntar', async () => {
    const user = userEvent.setup();
    fakeBackend(false);
    const confirm = vi.spyOn(window, 'confirm');
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('contraseña incorrecta', () => {
  it.each([
    ['activar', false, 'Activar', 'Continuar', '/auth/2fa/setup'],
    ['regenerar', true, 'Generar códigos nuevos', 'Generar códigos nuevos', '/auth/2fa/recovery-codes'],
    ['desactivar', true, 'Desactivar', 'Desactivar', '/auth/2fa/disable'],
  ])('al %s: muestra el mensaje y no cierra la sesión', async (_, enabled, open, submit, path) => {
    const user = userEvent.setup();
    fakeBackend(enabled, { [path]: [problem('invalid-password', 403)] });
    renderPage();

    await user.click(await screen.findByRole('button', { name: open }));
    await typePassword(user, 'OtraCosa9');
    await user.click(within(dialog()).getByRole('button', { name: submit }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Contraseña incorrecta.');
    expect(within(dialog()).getByLabelText('Contraseña')).toHaveAttribute('aria-invalid', 'true');
    expect(getStoredSession()).toEqual(session);
  });
});

describe('cuenta solo de Google', () => {
  const googleMessage =
    'Tu cuenta usa Google para iniciar sesión. Para protegerla con verificación en dos pasos, activala en tu cuenta de Google.';

  it('sin contraseña: en lugar de "Activar" explica que lo activa en Google', async () => {
    fakeBackend(false, {}, { hasPassword: false });
    renderPage();

    expect(await screen.findByText(googleMessage)).toBeInTheDocument();
    expect(screen.getByText('Desactivada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('con contraseña (has_password true) se ofrece "Activar" como siempre', async () => {
    fakeBackend(false, {}, { hasPassword: true });
    renderPage();

    expect(await screen.findByRole('button', { name: 'Activar' })).toBeInTheDocument();
    expect(screen.queryByText(googleMessage)).not.toBeInTheDocument();
  });

  it.each([
    ['activar', false, 'Activar', 'Continuar', '/auth/2fa/setup'],
    ['regenerar', true, 'Generar códigos nuevos', 'Generar códigos nuevos', '/auth/2fa/recovery-codes'],
    ['desactivar', true, 'Desactivar', 'Desactivar', '/auth/2fa/disable'],
  ])('si igual llega un 409 federated-account al %s, muestra su detail sin links', async (_, enabled, open, submit, path) => {
    const user = userEvent.setup();
    const detail = 'Tu cuenta usa Google para iniciar sesión. Detalle del backend.';
    fakeBackend(enabled, { [path]: [problem('federated-account', 409, detail)] });
    renderPage();

    await user.click(await screen.findByRole('button', { name: open }));
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: submit }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(detail);
    expect(within(dialog()).queryByRole('link')).not.toBeInTheDocument();
    expect(within(dialog()).queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(getStoredSession()).toEqual(session);
  });
});

describe('regenerar códigos', () => {
  it('muestra los nuevos, avisa que los anteriores no sirven y oculta el aviso de CA4', async () => {
    const user = userEvent.setup();
    storage.setItem('discordia.auth.recovery-code-notice', JSON.stringify({ recoveryCodesRemaining: 3 }));
    const { calls } = fakeBackend(true, {
      '/auth/2fa/recovery-codes': [json({ recovery_codes: NEW_CODES })],
    });
    renderPage();
    expect(screen.getByText(/Usaste un código de recuperación/)).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Generar códigos nuevos' }));
    expect(screen.queryByText(/Paso \d de 3/)).not.toBeInTheDocument();
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Generar códigos nuevos' }));

    expect(
      await screen.findByRole('heading', { name: 'Guardá tus códigos de recuperación' }),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText(/Los códigos anteriores ya no sirven\./)).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Códigos de recuperación' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(NEW_CODES);
    expect(screen.queryByText(/Usaste un código de recuperación/)).not.toBeInTheDocument();
    expect(calls('/auth/2fa/recovery-codes')[0].body).toEqual({ password: PASSWORD });

    await user.click(screen.getByRole('button', { name: 'Ya los guardé' }));
    expect(screen.getByText('Activada')).toBeInTheDocument();
  });
});

describe('desactivar (CA5)', () => {
  it('explica qué cambia, pide la contraseña y pasa a inactivo', async () => {
    const user = userEvent.setup();
    const { calls } = fakeBackend(true, {
      '/auth/2fa/disable': [new Response(null, { status: 204 })],
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Desactivar' }));
    expect(
      within(dialog()).getByText(/el inicio de sesión va a dejar de pedirte el código/),
    ).toBeInTheDocument();
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Desactivar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Desactivada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Desactivaste la verificación en dos pasos.',
    );
    expect(calls('/auth/2fa/disable')).toEqual([
      { body: { password: PASSWORD }, authorization: 'Bearer access' },
    ]);
  });
});

describe('otros errores', () => {
  it('429: muestra la espera en minutos', async () => {
    const user = userEvent.setup();
    fakeBackend(false, {
      '/auth/2fa/setup': [
        problem('too-many-attempts', 429, 'Demasiados intentos', { 'Retry-After': '240' }),
      ],
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      'Demasiados intentos. Probá de nuevo en 4 minutos.',
    );
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('409 (ya activada en otra pestaña): muestra el detail del backend', async () => {
    const user = userEvent.setup();
    const detail = 'Ya tenés la verificación en dos pasos activada.';
    fakeBackend(false, { '/auth/2fa/setup': [problem('mfa-already-enabled', 409, detail)] });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(detail);
  });

  it.each([
    ['503', () => problem('temporarily-unavailable', 503)],
    ['un error de red', () => new TypeError('Failed to fetch')],
  ])('%s: "Reintentar" repite la acción', async (_, failure) => {
    const user = userEvent.setup();
    const { calls } = fakeBackend(false, {
      '/auth/2fa/setup': [failure(), json({ otpauth_uri: OTPAUTH, secret: SECRET })],
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));
    expect(await within(dialog()).findByRole('alert')).toBeInTheDocument();

    await user.click(within(dialog()).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Escaneá el código QR' })).toBeInTheDocument();
    expect(calls('/auth/2fa/setup').map((call) => call.body)).toEqual([
      { password: PASSWORD },
      { password: PASSWORD },
    ]);
    expect(getStoredSession()).toEqual(session);
  });

  it('muestra el estado de carga en el botón', async () => {
    const user = userEvent.setup();
    let resolve!: (response: Response) => void;
    fakeBackend(false, {});
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Activar' }));
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((res) => (resolve = res)));

    await typePassword(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar' }));

    expect(within(dialog()).getByRole('button', { name: 'Verificando...' })).toBeDisabled();
    expect(within(dialog()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    resolve(json({ otpauth_uri: OTPAUTH, secret: SECRET }));
    expect(await screen.findByRole('heading', { name: 'Escaneá el código QR' })).toBeInTheDocument();
  });
});
