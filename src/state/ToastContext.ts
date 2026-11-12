import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastOptions {
  tone?: ToastTone;
  /** Milisegundos hasta cerrarse solo; null lo deja hasta que se cierre a mano. */
  duration?: number | null;
  /**
   * Clave para reemplazar en lugar de apilar: un aviso nuevo con la misma clave
   * pisa al anterior (p. ej. un solo aviso de membresía a la vez).
   */
  key?: string;
  /** Botón dentro del aviso (p. ej. "Hacete Premium"); al tocarlo, el aviso se cierra. */
  action?: { label: string; onClick: () => void };
}

export interface ToastContextValue {
  show: (message: string, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
  /** Cierra el aviso con esa clave, si está visible. */
  dismissKey: (key: string) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

/** Sin provider (componentes sueltos en tests) los avisos no se muestran. */
const silentToast: ToastContextValue = { show: () => 0, dismiss: () => {}, dismissKey: () => {} };

export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? silentToast;
}
