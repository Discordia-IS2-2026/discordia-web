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
}

export interface ToastContextValue {
  show: (message: string, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
  /** Cierra el aviso con esa clave, si está visible. */
  dismissKey: (key: string) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast debe usarse dentro de <ToastProvider>.');
  return value;
}
