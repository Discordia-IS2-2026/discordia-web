export class CheckoutWindowError extends Error {}

/** Reserve synchronously during the click; detach before navigating outside Discordia. */
export function reserveCheckoutWindow(navigateTo?: (url: string) => void) {
  if (navigateTo) return { navigate: navigateTo, close: () => {} };
  const tab = window.open('about:blank', '_blank');
  if (!tab)
    throw new CheckoutWindowError(
      'Permití abrir nuevas pestañas para continuar con Mercado Pago. No se inició un nuevo pago.',
    );
  let navigated = false;
  let released = false;
  try {
    tab.opener = null;
    if (tab.opener !== null) throw new Error('Opener was not detached');
    tab.document.title = 'Preparando Mercado Pago…';
  } catch {
    tab.close();
    throw new CheckoutWindowError(
      'No pudimos abrir una pestaña segura. Revisá los permisos del navegador y reintentá.',
    );
  }
  return {
    navigate(url: string) {
      if (released || tab.closed)
        throw new CheckoutWindowError(
          'La pestaña de pago se cerró. Podés retomar la misma operación.',
        );
      tab.location.replace(url);
      navigated = true;
    },
    close() {
      if (!navigated && !released) {
        released = true;
        if (!tab.closed) tab.close();
      }
    },
  };
}
