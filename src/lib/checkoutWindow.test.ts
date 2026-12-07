import { afterEach, expect, it, vi } from 'vitest';
import { reserveCheckoutWindow } from './checkoutWindow';

afterEach(() => vi.restoreAllMocks());
function popup() {
  const tab = {
    opener: window as Window | null,
    closed: false,
    document: { title: '' },
    location: { replace: vi.fn() },
    close: vi.fn(),
  };
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  return tab;
}
it('detaches opener synchronously and closes an unused tab', () => {
  const tab = popup();
  const checkout = reserveCheckoutWindow();
  expect(window.open).toHaveBeenCalledWith('about:blank', '_blank');
  expect(tab.opener).toBeNull();
  expect(tab.location.replace).not.toHaveBeenCalled();
  checkout.close();
  expect(tab.close).toHaveBeenCalledOnce();
});
it('navigates only the reserved tab and never closes a dispatched checkout', () => {
  const tab = popup();
  const checkout = reserveCheckoutWindow();
  checkout.navigate('https://www.mercadopago.com.ar/checkout');
  checkout.close();
  expect(tab.location.replace).toHaveBeenCalledOnce();
  expect(tab.close).not.toHaveBeenCalled();
});
it('reports popup blocking and a user-closed tab', () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  expect(() => reserveCheckoutWindow()).toThrow(/Permití abrir/);
  const tab = popup();
  const checkout = reserveCheckoutWindow();
  tab.closed = true;
  expect(() => checkout.navigate('https://www.mercadopago.com.ar')).toThrow(/se cerró/);
  expect(tab.location.replace).not.toHaveBeenCalled();
});
it('closes rather than navigating if opener cannot be detached', () => {
  const tab = popup();
  Object.defineProperty(tab, 'opener', { writable: false });
  expect(() => reserveCheckoutWindow()).toThrow(/pestaña segura/);
  expect(tab.close).toHaveBeenCalledOnce();
});
