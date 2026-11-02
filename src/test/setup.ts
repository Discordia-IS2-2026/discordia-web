import '@testing-library/jest-dom/vitest';

import { configureDiscordia, createMemoryStorage } from '@discordia/core';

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
