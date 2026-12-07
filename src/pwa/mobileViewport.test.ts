import { afterEach, describe, expect, it, vi } from 'vitest';

import { installMobileViewportFixes } from './mobileViewport';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

/** visualViewport falso: jsdom no lo implementa. */
function fakeViewport(height: number) {
  const target = new EventTarget() as EventTarget & { height: number };
  target.height = height;
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: target });
  return target;
}

const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');

describe('installMobileViewportFixes', () => {
  let uninstall = () => {};
  afterEach(() => {
    uninstall();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    Reflect.deleteProperty(window, 'visualViewport');
  });

  it('en la PC no hace nada', () => {
    fakeViewport(800);
    uninstall = installMobileViewportFixes();

    const gesture = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(false);
    expect(appHeight()).toBe('');
  });

  it('en iPhone bloquea el zoom con dos dedos', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
    fakeViewport(800);
    uninstall = installMobileViewportFixes();

    const gesture = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(true);
  });

  it('en iPhone sigue el alto visible al abrir el teclado y vuelve la app a su lugar', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(300);
    document.body.innerHTML = '<div data-app-shell></div>';
    const viewport = fakeViewport(800);
    uninstall = installMobileViewportFixes();
    expect(appHeight()).toBe('800px');

    viewport.height = 460.4; // se abre el teclado
    viewport.dispatchEvent(new Event('resize'));
    expect(appHeight()).toBe('460px');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('fuera de la app (landing, login) no toca el scroll de la página', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(300);
    const viewport = fakeViewport(800);
    uninstall = installMobileViewportFixes();

    viewport.dispatchEvent(new Event('resize'));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
