import '@testing-library/jest-dom/vitest';

import { configureDiscordia, createMemoryStorage } from '@discordia/core';
import { vi } from 'vitest';

// Los tests no dependen del .env de cada uno: sin client id no se carga el script
// real de Google (en jsdom nunca carga y su timeout de 8 s saltaba en medio de otro
// test cuando el archivo tardaba más). googleLogin.test.tsx mockea el cargador.
vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');

configureDiscordia({
  apiUrl: 'http://localhost:3000',
  messagingUrl: 'http://localhost:4030',
  storage: createMemoryStorage(),
});
// jsdom no implementa <dialog> modal. Polyfill mínimo para los componentes de
// src/ui; los tests que ya hacen su propio stub lo siguen pisando.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}
