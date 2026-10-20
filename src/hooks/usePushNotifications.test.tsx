import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, AuthContext, pushApi } from '@discordia/core';
import type { AuthContextValue } from '@discordia/core';
import { LogoutButton } from '../components/LogoutButton';
import { PushNotificationsToggle } from '../components/PushNotificationsToggle';
import {
  DENIED_HELP,
  PUSH_OWNER_KEY,
  SERVICE_WORKER_URL,
  unsubscribeThisBrowser,
  usePushNotifications,
  vapidKeyToUint8Array,
} from './usePushNotifications';

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
// Clave VAPID pública real (65 bytes en base64url, sin padding).
const PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

const auth = (overrides: Partial<AuthContextValue> = {}): AuthContextValue => ({
  user: {
    id: USER_ID,
    name: 'Ana',
    email: 'ana@test.local',
    role: 'user',
    created_at: '2026-10-01T00:00:00.000Z',
  },
  accessToken: 'token',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
  ...overrides,
});

interface FakeSubscription {
  endpoint: string;
  toJSON: () => unknown;
  unsubscribe: ReturnType<typeof vi.fn>;
}

const fakeSubscription = (): FakeSubscription => ({
  endpoint: ENDPOINT,
  toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: vi.fn(async () => true),
});

/**
 * Navegador falso: Notification, PushManager y navigator.serviceWorker con una
 * registración cuyo pushManager guarda la suscripción actual.
 */
const installBrowser = ({
  permission = 'default' as NotificationPermission,
  grant = 'granted' as NotificationPermission,
  subscription = null as FakeSubscription | null,
} = {}) => {
  const state = { subscription };
  const pushManager = {
    getSubscription: vi.fn(async () => state.subscription),
    subscribe: vi.fn(async () => {
      state.subscription = fakeSubscription();
      return state.subscription;
    }),
  };
  const registration = { pushManager };
  const serviceWorker = {
    register: vi.fn(async () => registration),
    getRegistration: vi.fn(async () => registration),
    ready: Promise.resolve(registration),
  };
  const requestPermission = vi.fn(async () => grant);
  vi.stubGlobal('Notification', { permission, requestPermission });
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
  return { state, pushManager, serviceWorker, requestPermission };
};

const removeBrowserSupport = () => {
  vi.unstubAllGlobals();
  // jsdom no tiene serviceWorker: se borra el que se haya definido.
  Reflect.deleteProperty(navigator, 'serviceWorker');
};

const mockApi = () => ({
  getVapidPublicKey: vi
    .spyOn(pushApi, 'getVapidPublicKey')
    .mockResolvedValue({ publicKey: PUBLIC_KEY }),
  subscribe: vi.spyOn(pushApi, 'subscribe').mockResolvedValue(undefined),
  unsubscribe: vi.spyOn(pushApi, 'unsubscribe').mockResolvedValue(undefined),
  getPreferences: vi.spyOn(pushApi, 'getPreferences').mockResolvedValue({ enabled: true }),
  setPreferences: vi
    .spyOn(pushApi, 'setPreferences')
    .mockImplementation(async (preferences) => preferences),
});

const wrapper =
  (value: AuthContextValue = auth()) =>
  ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );

const renderPush = (value?: AuthContextValue) =>
  renderHook(() => usePushNotifications(), { wrapper: wrapper(value) });

/** Orden de las llamadas a varios mocks, por nombre. */
const callOrder = (mocks: Record<string, ReturnType<typeof vi.fn>>) =>
  Object.entries(mocks)
    .flatMap(([name, mock]) => mock.mock.invocationCallOrder.map((order) => [order, name] as const))
    .sort(([a], [b]) => a - b)
    .map(([, name]) => name);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  removeBrowserSupport();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('usePushNotifications: support and initial state', () => {
  it('is unsupported without service workers, PushManager or Notification', () => {
    removeBrowserSupport();
    const api = mockApi();

    const { result } = renderPush();

    expect(result.current.status).toBe('unsupported');
    expect(api.getPreferences).not.toHaveBeenCalled();
  });

  it('starts off without a subscription and never asks for permission on its own', async () => {
    const browser = installBrowser();
    const api = mockApi();

    const { result } = renderPush();

    await waitFor(() => expect(result.current.status).toBe('off'));
    expect(browser.requestPermission).not.toHaveBeenCalled();
    expect(browser.serviceWorker.register).not.toHaveBeenCalled();
    expect(api.getPreferences).not.toHaveBeenCalled();
  });

  it('is on when this browser is subscribed by this user and push is enabled', async () => {
    installBrowser({ permission: 'granted', subscription: fakeSubscription() });
    window.localStorage.setItem(PUSH_OWNER_KEY, USER_ID);
    const api = mockApi();

    const { result } = renderPush();

    await waitFor(() => expect(result.current.status).toBe('on'));
    expect(api.getPreferences).toHaveBeenCalledTimes(1);
  });

  it('is off when push was disabled from another device', async () => {
    installBrowser({ permission: 'granted', subscription: fakeSubscription() });
    window.localStorage.setItem(PUSH_OWNER_KEY, USER_ID);
    mockApi().getPreferences.mockResolvedValue({ enabled: false });

    const { result } = renderPush();

    await waitFor(() => expect(result.current.status).toBe('off'));
  });

  it("drops a subscription left by another account, without touching that user's data", async () => {
    const subscription = fakeSubscription();
    installBrowser({ permission: 'granted', subscription });
    window.localStorage.setItem(PUSH_OWNER_KEY, OTHER_ID);
    const api = mockApi();

    const { result } = renderPush();

    await waitFor(() => expect(result.current.status).toBe('off'));
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.unsubscribe).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(PUSH_OWNER_KEY)).toBeNull();
  });

  it('is denied, with instructions, when notifications are blocked for the site', async () => {
    installBrowser({ permission: 'denied' });
    mockApi();

    const { result } = renderPush();

    await waitFor(() => expect(result.current.status).toBe('denied'));
    expect(result.current.error).toBe(DENIED_HELP);
  });
});

describe('usePushNotifications: enable', () => {
  it('asks for permission, registers sw.js, subscribes with the VAPID key and saves it', async () => {
    const browser = installBrowser();
    const api = mockApi();
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(result.current.status).toBe('on');
    expect(result.current.error).toBeNull();
    expect(browser.serviceWorker.register).toHaveBeenCalledWith(SERVICE_WORKER_URL);
    expect(browser.pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: vapidKeyToUint8Array(PUBLIC_KEY),
    });
    expect(api.subscribe).toHaveBeenCalledWith({
      endpoint: ENDPOINT,
      expirationTime: null,
      keys: { p256dh: 'p', auth: 'a' },
    });
    expect(api.setPreferences).toHaveBeenCalledWith({ enabled: true });
    expect(
      callOrder({
        permission: browser.requestPermission,
        register: browser.serviceWorker.register,
        key: api.getVapidPublicKey,
        subscribe: browser.pushManager.subscribe,
        save: api.subscribe,
        enable: api.setPreferences,
      }),
    ).toEqual(['permission', 'register', 'key', 'subscribe', 'save', 'enable']);
    expect(window.localStorage.getItem(PUSH_OWNER_KEY)).toBe(USER_ID);
  });

  it('reuses an existing browser subscription instead of creating another', async () => {
    const existing = fakeSubscription();
    const browser = installBrowser({ permission: 'granted', subscription: existing });
    window.localStorage.setItem(PUSH_OWNER_KEY, USER_ID);
    const api = mockApi();
    api.getPreferences.mockResolvedValue({ enabled: false });
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(browser.pushManager.subscribe).not.toHaveBeenCalled();
    expect(api.subscribe).toHaveBeenCalledWith(existing.toJSON());
    expect(result.current.status).toBe('on');
  });

  it('stops when permission is denied, explaining how to unblock it', async () => {
    const browser = installBrowser({ grant: 'denied' });
    const api = mockApi();
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(result.current.status).toBe('denied');
    expect(result.current.error).toBe(DENIED_HELP);
    expect(browser.serviceWorker.register).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it('stays off with a retry hint when the permission prompt is dismissed', async () => {
    installBrowser({ grant: 'default' });
    const api = mockApi();
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(result.current.status).toBe('off');
    expect(result.current.error).toMatch(/Permitir/);
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it('explains when the server has push disabled (404 on the VAPID key)', async () => {
    const browser = installBrowser();
    const api = mockApi();
    api.getVapidPublicKey.mockRejectedValue(new ApiError('not found', 404, null));
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(result.current.status).toBe('off');
    expect(result.current.error).toBe(
      'Las notificaciones push no están disponibles en este servidor.',
    );
    expect(browser.pushManager.subscribe).not.toHaveBeenCalled();
    expect(result.current.isBusy).toBe(false);
  });

  it('shows an actionable error when saving the subscription fails', async () => {
    installBrowser();
    const api = mockApi();
    api.subscribe.mockRejectedValue(new ApiError('Servicio no disponible', 503, null));
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(result.current.status).toBe('off');
    expect(result.current.error).toBeTruthy();
    expect(api.setPreferences).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(PUSH_OWNER_KEY)).toBeNull();
  });
});

describe('usePushNotifications: disable', () => {
  const enabledBrowser = () => {
    const subscription = fakeSubscription();
    const browser = installBrowser({ permission: 'granted', subscription });
    window.localStorage.setItem(PUSH_OWNER_KEY, USER_ID);
    return { browser, subscription };
  };

  it('turns the preference off, unsubscribes the browser and deletes it on the server', async () => {
    const { subscription } = enabledBrowser();
    const api = mockApi();
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('on'));

    await act(() => result.current.disable());

    expect(result.current.status).toBe('off');
    expect(api.setPreferences).toHaveBeenCalledWith({ enabled: false });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.unsubscribe).toHaveBeenCalledWith(ENDPOINT);
    expect(
      callOrder({
        preference: api.setPreferences,
        browser: subscription.unsubscribe,
        server: api.unsubscribe,
      }),
    ).toEqual(['preference', 'browser', 'server']);
    expect(window.localStorage.getItem(PUSH_OWNER_KEY)).toBeNull();
  });

  it('keeps it on and shows the error when the preference cannot be saved', async () => {
    const { subscription } = enabledBrowser();
    const api = mockApi();
    api.setPreferences.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = renderPush();
    await waitFor(() => expect(result.current.status).toBe('on'));

    await act(() => result.current.disable());

    expect(result.current.status).toBe('on');
    expect(result.current.error).toBeTruthy();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
  });
});

describe('vapidKeyToUint8Array', () => {
  it('decodes base64url (without padding) to the 65 raw bytes of the key', () => {
    const bytes = vapidKeyToUint8Array(PUBLIC_KEY);

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04); // punto P-256 sin comprimir
    expect(Array.from(vapidKeyToUint8Array('-_8'))).toEqual([0xfb, 0xff]);
  });
});

describe('PushNotificationsToggle', () => {
  const renderToggle = () =>
    render(
      <AuthContext.Provider value={auth()}>
        <PushNotificationsToggle />
      </AuthContext.Provider>,
    );

  it('is a disabled switch with an explanation when push is not supported', () => {
    removeBrowserSupport();
    mockApi();

    renderToggle();

    const toggle = screen.getByRole('switch', { name: 'Notificaciones push' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Este navegador no soporta notificaciones push.')).toBeVisible();
  });

  it('turns on with a click and off with another', async () => {
    const user = userEvent.setup();
    const browser = installBrowser();
    const api = mockApi();
    renderToggle();
    const toggle = screen.getByRole('switch', { name: 'Notificaciones push' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(browser.requestPermission).not.toHaveBeenCalled();

    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(browser.requestPermission).toHaveBeenCalledTimes(1);

    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    expect(api.unsubscribe).toHaveBeenCalledWith(ENDPOINT);
  });

  it('shows how to unblock notifications when they are denied', async () => {
    installBrowser({ permission: 'denied' });
    mockApi();

    renderToggle();

    expect(await screen.findByRole('alert')).toHaveTextContent(DENIED_HELP);
    // Sigue habilitado: si el usuario las desbloqueó, volver a tocarlo lo detecta.
    expect(screen.getByRole('switch', { name: 'Notificaciones push' })).toBeEnabled();
  });
});

describe('logout', () => {
  const renderLogout = (value: AuthContextValue) =>
    render(
      <AuthContext.Provider value={value}>
        <LogoutButton />
      </AuthContext.Provider>,
    );

  it('unsubscribes this browser and deletes it on the server before logging out', async () => {
    const user = userEvent.setup();
    const subscription = fakeSubscription();
    installBrowser({ permission: 'granted', subscription });
    window.localStorage.setItem(PUSH_OWNER_KEY, USER_ID);
    const api = mockApi();
    const value = auth();

    renderLogout(value);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    await waitFor(() => expect(value.logout).toHaveBeenCalledTimes(1));
    expect(
      callOrder({
        browser: subscription.unsubscribe,
        server: api.unsubscribe,
        logout: value.logout as ReturnType<typeof vi.fn>,
      }),
    ).toEqual(['browser', 'server', 'logout']);
    expect(window.localStorage.getItem(PUSH_OWNER_KEY)).toBeNull();
  });

  it('still logs out when the DELETE fails', async () => {
    const user = userEvent.setup();
    installBrowser({ permission: 'granted', subscription: fakeSubscription() });
    mockApi().unsubscribe.mockRejectedValue(new TypeError('Failed to fetch'));
    const value = auth();

    renderLogout(value);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    await waitFor(() => expect(value.logout).toHaveBeenCalledTimes(1));
  });

  it('logs out right away in browsers without push', async () => {
    const user = userEvent.setup();
    removeBrowserSupport();
    const api = mockApi();
    const value = auth();

    renderLogout(value);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    await waitFor(() => expect(value.logout).toHaveBeenCalledTimes(1));
    expect(api.unsubscribe).not.toHaveBeenCalled();
  });

  it('never waits more than 3 s for a hanging DELETE', async () => {
    vi.useFakeTimers();
    installBrowser({ permission: 'granted', subscription: fakeSubscription() });
    mockApi().unsubscribe.mockReturnValue(new Promise(() => undefined));
    let finished = false;

    const pending = unsubscribeThisBrowser().then(() => {
      finished = true;
    });
    await vi.advanceTimersByTimeAsync(2_999);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(finished).toBe(true);
  });
});
