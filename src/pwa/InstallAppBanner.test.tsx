import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InstallAppBanner } from './InstallAppBanner';
import { INSTALL_HINT_DISMISSED_KEY, isIOS, isMobileDevice, isStandalone } from './installPlatform';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const fakeNavigator = (overrides: Partial<Navigator> & { standalone?: boolean }) =>
  ({
    userAgent: DESKTOP_UA,
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    ...overrides,
  }) as Navigator & { standalone?: boolean };

const setUserAgent = (userAgent: string) =>
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);

describe('installPlatform', () => {
  it('reconoce iPhone y el iPad que se presenta como Mac', () => {
    expect(isIOS(fakeNavigator({ userAgent: IPHONE_UA }))).toBe(true);
    expect(isIOS(fakeNavigator({ platform: 'MacIntel', maxTouchPoints: 5 }))).toBe(true);
    expect(isIOS(fakeNavigator({ platform: 'MacIntel', maxTouchPoints: 0 }))).toBe(false);
    expect(isIOS(fakeNavigator({}))).toBe(false);
  });

  it('solo cuenta como celular a iOS y Android', () => {
    expect(isMobileDevice(fakeNavigator({ userAgent: IPHONE_UA }))).toBe(true);
    expect(isMobileDevice(fakeNavigator({ userAgent: ANDROID_UA }))).toBe(true);
    expect(isMobileDevice(fakeNavigator({}))).toBe(false);
  });

  it('detecta la app instalada por navigator.standalone (iOS) o display-mode', () => {
    const win = (standalone: boolean, matches: boolean) =>
      ({
        navigator: fakeNavigator({ standalone }),
        matchMedia: () => ({ matches }),
      }) as unknown as Window;
    expect(isStandalone(win(true, false))).toBe(true);
    expect(isStandalone(win(false, true))).toBe(true);
    expect(isStandalone(win(false, false))).toBe(false);
  });
});

describe('InstallAppBanner', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('en iPhone explica cómo agregarla al inicio y no vuelve después de cerrarla', async () => {
    setUserAgent(IPHONE_UA);
    const { unmount } = render(<InstallAppBanner />);

    expect(screen.getByRole('region', { name: 'Instalar Discordia' })).toHaveTextContent(
      'Agregar a inicio',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: 'Instalar Discordia' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(INSTALL_HINT_DISMISSED_KEY)).not.toBeNull();

    unmount();
    render(<InstallAppBanner />);
    expect(screen.queryByRole('region', { name: 'Instalar Discordia' })).not.toBeInTheDocument();
  });

  const installEvent = () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(event);
    });
    return { event, prompt };
  };

  it('en Android aparece cuando el navegador ofrece instalar y abre su diálogo', async () => {
    setUserAgent(ANDROID_UA);
    render(<InstallAppBanner />);
    expect(screen.queryByRole('region', { name: 'Instalar Discordia' })).not.toBeInTheDocument();

    const { event, prompt } = installEvent();
    expect(event.defaultPrevented).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('region', { name: 'Instalar Discordia' })).not.toBeInTheDocument();
  });

  it('en la PC no aparece nunca, aunque Chrome ofrezca instalar', () => {
    setUserAgent(DESKTOP_UA);
    render(<InstallAppBanner />);

    const { event } = installEvent();
    // Sin preventDefault: Chrome sigue mostrando su propio ícono de instalar en la barra.
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole('region', { name: 'Instalar Discordia' })).not.toBeInTheDocument();
  });
});
