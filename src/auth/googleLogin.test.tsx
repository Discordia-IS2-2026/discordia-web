import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, AuthProvider, getStoredSession, removeStoredSession } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import type { AuthSession, GoogleUsernameRequired } from '@discordia/core';

import { RecoveryCodeNotice } from '../components/RecoveryCodeNotice';
import { LoginPage } from '../pages/LoginPage';
import { ChooseUsernamePage } from '../pages/ChooseUsernamePage';
import { RegisterPage } from '../pages/RegisterPage';
import {
  clearPendingGoogleSignup,
  getPendingGoogleSignup,
  storePendingGoogleSignup,
} from './pendingGoogleSignup';

const mocks = vi.hoisted(() => ({
  google: vi.fn(),
  googleComplete: vi.fn(),
  googleUsernameCheck: vi.fn(),
  loginTwoFactor: vi.fn(),
  clientId: 'test-client-id' as string | undefined,
  loadGis: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  // Se modifica el mismo objeto: useUsernameAvailability lo importa por su ruta interna del core.
  Object.assign(actual.authApi, {
    google: mocks.google,
    googleComplete: mocks.googleComplete,
    googleUsernameCheck: mocks.googleUsernameCheck,
    loginTwoFactor: mocks.loginTwoFactor,
  });
  return actual;
});

vi.mock('./googleIdentityServices', () => ({
  getGoogleClientId: () => mocks.clientId,
  loadGoogleIdentityServices: mocks.loadGis,
}));

/** Google Identity Services falso: el botón que "renderiza" entrega un ID token al hacer click. */
function fakeGis() {
  let callback: ((response: { credential: string }) => void) | null = null;
  return {
    initialize: vi.fn((config: { callback: (response: { credential: string }) => void }) => {
      callback = config.callback;
    }),
    renderButton: vi.fn((parent: HTMLElement) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Continuar con Google';
      button.onclick = () => callback?.({ credential: 'google-id-token' });
      parent.appendChild(button);
    }),
    disableAutoSelect: vi.fn(),
  };
}

const session: AuthSession = {
  user: {
    id: 'u1',
    name: 'ana',
    email: 'ana@gmail.com',
    role: 'user',
    created_at: '2026-10-28T00:00:00Z',
  },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

const signup: GoogleUsernameRequired = {
  status: 'username_required',
  signup_token: 'signup-token',
  email: 'ana@gmail.com',
  suggested_name: 'Ana',
  avatar_url: null,
};

const challenge = { mfa_required: true, mfa_token: 'mfa-token', expires_in: 300 };
const googleChallenge = { status: 'mfa_required', ...challenge };

function LocationState() {
  return <span data-testid="location-state">{JSON.stringify(useLocation().state)}</span>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="welcome/username" element={<ChooseUsernamePage />} />
          <Route
            path="app"
            element={
              <>
                <p>Dentro de la app</p>
                <RecoveryCodeNotice />
              </>
            }
          />
        </Routes>
        <LocationState />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.clientId = 'test-client-id';
  mocks.loadGis.mockResolvedValue(fakeGis());
  mocks.googleUsernameCheck.mockResolvedValue({ name: 'Ana', available: true });
});

afterEach(() => {
  vi.clearAllMocks();
  removeStoredSession();
  clearPendingGoogleSignup();
});

describe('Login con Google', () => {
  it('CA2: con cuenta existente entra directo a la app', async () => {
    const user = userEvent.setup();
    mocks.google.mockResolvedValue({ status: 'authenticated', session });

    renderAt('/login');
    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }));

    expect(await screen.findByText('Dentro de la app')).toBeInTheDocument();
    expect(mocks.google).toHaveBeenCalledWith({ id_token: 'google-id-token' });
  });

  it('CA1: sin cuenta lleva a elegir el nombre de usuario', async () => {
    const user = userEvent.setup();
    mocks.google.mockResolvedValue(signup);

    renderAt('/login');
    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }));

    expect(
      await screen.findByRole('heading', { name: '¿Cuál será tu nombre de usuario?' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre de usuario')).toHaveValue('Ana');
  });

  it('un status desconocido muestra un error y no la pantalla de nombre', async () => {
    const user = userEvent.setup();
    mocks.google.mockResolvedValue({ status: 'otro_estado' });

    renderAt('/login');
    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos iniciar sesión con Google. Intentá de nuevo en unos minutos.',
    );
    expect(screen.getByLabelText('Correo electrónico')).toBeInTheDocument();
    expect(getPendingGoogleSignup()).toBeNull();
  });

  it('CA3: si el backend no puede validar con Google, avisa y deja el formulario', async () => {
    const user = userEvent.setup();
    mocks.google.mockRejectedValue(new ApiError('Google no está respondiendo.', 503, null));

    renderAt('/login');
    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Podés ingresar con tu email y contraseña',
    );
    expect(screen.getByLabelText('Correo electrónico')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it('CA3: si el script de Google no carga, avisa y oculta el botón', async () => {
    mocks.loadGis.mockRejectedValue(new Error('offline'));

    renderAt('/login');

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar con Google');
    expect(screen.queryByTestId('google-signin')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });

  it('sin client ID configurado no ofrece Google', async () => {
    mocks.clientId = undefined;

    renderAt('/login');

    expect(screen.queryByTestId('google-signin')).not.toBeInTheDocument();
    expect(mocks.loadGis).not.toHaveBeenCalled();
  });
});

describe('Login con Google y 2FA', () => {
  const codeStep = () => screen.findByRole('heading', { name: 'Verificación en dos pasos' });

  async function reachCodeStep(path: string) {
    const user = userEvent.setup();
    mocks.google.mockResolvedValue(googleChallenge);
    renderAt(path);
    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }));
    await codeStep();
    return user;
  }

  it('desde el login lleva al paso del código y entra con el TOTP', async () => {
    mocks.loginTwoFactor.mockResolvedValue({
      ...session,
      recovery_code_used: false,
      recovery_codes_remaining: null,
    });
    const user = await reachCodeStep('/login');

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByText('Dentro de la app')).toBeInTheDocument();
    expect(mocks.loginTwoFactor).toHaveBeenCalledWith({ mfa_token: 'mfa-token', code: '123456' });
    expect(getStoredSession()).toEqual(session);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('un código incorrecto muestra el error del login y sigue en el paso', async () => {
    mocks.loginTwoFactor.mockRejectedValue(new ApiError('codigo', 400, null));
    const user = await reachCodeStep('/login');

    await user.type(screen.getByLabelText('Código de verificación'), '000000');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Código incorrecto o vencido');
    expect(getStoredSession()).toBeNull();
  });

  it('un mfa_token vencido vuelve a las credenciales con el mensaje del login', async () => {
    mocks.loginTwoFactor.mockRejectedValue(new ApiError('token', 401, null));
    const user = await reachCodeStep('/login');

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La verificación ya no es válida. Iniciá sesión de nuevo.',
    );
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument();
  });

  it('desde el registro lleva a /login y no deja el token en el historial', async () => {
    await reachCodeStep('/register');

    expect(screen.getByLabelText('Código de verificación')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location-state')).toHaveTextContent('null'));
  });

  it('CA4: con un código de recuperación entra y deja el aviso', async () => {
    mocks.loginTwoFactor.mockResolvedValue({
      ...session,
      recovery_code_used: true,
      recovery_codes_remaining: 7,
    });
    const user = await reachCodeStep('/login');

    await user.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await user.type(screen.getByLabelText('Código de recuperación'), 'AAAA-BBBB-CCCC-DDDD');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Usaste un código de recuperación. Te quedan 7.',
    );
    expect(mocks.loginTwoFactor).toHaveBeenCalledWith({
      mfa_token: 'mfa-token',
      code: 'AAAA-BBBB-CCCC-DDDD',
    });
  });
});

describe('Elegir nombre de usuario', () => {
  it('sin un alta pendiente vuelve al login', () => {
    renderAt('/welcome/username');

    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('crea la cuenta con el nombre elegido y entra a la app', async () => {
    const user = userEvent.setup();
    storePendingGoogleSignup(signup);
    mocks.googleComplete.mockResolvedValue(session);

    renderAt('/welcome/username');
    const input = screen.getByLabelText('Nombre de usuario');
    await user.clear(input);
    await user.type(input, '  ana_dev ');
    expect(await screen.findByText('¡Está libre!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Entrar a Discordia' }));

    expect(mocks.googleComplete).toHaveBeenCalledWith({
      signup_token: 'signup-token',
      name: 'ana_dev',
    });
    expect(await screen.findByText('Dentro de la app', {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('si la cuenta existente tiene 2FA va al paso del código sin login ni celebración', async () => {
    const user = userEvent.setup();
    storePendingGoogleSignup(signup);
    mocks.googleComplete.mockResolvedValue(challenge);
    mocks.loginTwoFactor.mockResolvedValue({
      ...session,
      recovery_code_used: false,
      recovery_codes_remaining: null,
    });

    renderAt('/welcome/username');
    await screen.findByText('¡Está libre!');
    await user.click(screen.getByRole('button', { name: 'Entrar a Discordia' }));

    expect(
      await screen.findByRole('heading', { name: 'Verificación en dos pasos' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '¡Listo!' })).not.toBeInTheDocument();
    expect(getStoredSession()).toBeNull();
    expect(getPendingGoogleSignup()).toBeNull();

    await user.type(screen.getByLabelText('Código de verificación'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByText('Dentro de la app')).toBeInTheDocument();
    expect(mocks.loginTwoFactor).toHaveBeenCalledWith({ mfa_token: 'mfa-token', code: '123456' });
  });

  it('avisa en vivo si el nombre está en uso y no deja enviarlo', async () => {
    const user = userEvent.setup();
    storePendingGoogleSignup(signup);
    mocks.googleUsernameCheck.mockResolvedValue({ name: 'ocupado', available: false });

    renderAt('/welcome/username');
    const input = screen.getByLabelText('Nombre de usuario');
    await user.clear(input);
    await user.type(input, 'ocupado');

    expect(await screen.findByText('Ese nombre ya está en uso.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar a Discordia' })).toBeDisabled();
  });

  it('si el signup token venció ofrece volver a iniciar sesión', async () => {
    const user = userEvent.setup();
    storePendingGoogleSignup(signup);
    mocks.googleComplete.mockRejectedValue(new ApiError('El token expiro', 401, null));

    renderAt('/welcome/username');
    await screen.findByText('¡Está libre!');
    await user.click(screen.getByRole('button', { name: 'Entrar a Discordia' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('la sesión con Google venció');
    expect(screen.getByRole('link', { name: 'Volver a iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
