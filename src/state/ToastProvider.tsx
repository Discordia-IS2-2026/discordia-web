import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cx } from '../ui/cx';
import { IconButton } from '../ui/IconButton';
import { ToastContext } from './ToastContext';
import type { ToastOptions, ToastTone } from './ToastContext';

/** Duración del prototipo para avisos transitorios. */
export const TOAST_DURATION_MS = 3000;

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number | null;
  key?: string;
  action?: ToastOptions['action'];
}

const toneClasses: Record<ToastTone, string> = {
  info: 'border-white/10',
  success: 'border-success-400/30',
  error: 'border-danger-400/30',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback(
    (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)),
    [],
  );
  const dismissKey = useCallback(
    (key: string) => setToasts((current) => current.filter((toast) => toast.key !== key)),
    [],
  );
  const show = useCallback((message: string, options: ToastOptions = {}) => {
    const toast: ToastItem = {
      id: ++nextId.current,
      message,
      tone: options.tone ?? 'info',
      duration: options.duration === undefined ? TOAST_DURATION_MS : options.duration,
      key: options.key,
      action: options.action,
    };
    setToasts((current) => [
      ...current.filter((item) => !toast.key || item.key !== toast.key),
      toast,
    ]);
    return toast.id;
  }, []);

  const value = useMemo(() => ({ show, dismiss, dismissKey }), [show, dismiss, dismissKey]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <Toast key={toast.id} onDismiss={dismiss} toast={toast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);

  // Se pausa con el mouse encima o con foco adentro, para que se pueda leer.
  useEffect(() => {
    if (toast.duration === null || paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.duration, paused, onDismiss]);

  return (
    <div
      className={cx(
        'pointer-events-auto flex max-w-full animate-toast-in items-center gap-3 rounded-xl border bg-surface-chip py-2.5 pr-2 pl-4 text-xs font-semibold text-fg shadow-2xl',
        toneClasses[toast.tone],
      )}
      onBlur={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <span className="min-w-0">{toast.message}</span>
      {toast.action && (
        <button
          className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-fg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-primary-300"
          onClick={() => {
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
          type="button"
        >
          {toast.action.label}
        </button>
      )}
      <IconButton
        icon="x"
        iconSize={14}
        label="Cerrar aviso"
        onClick={() => onDismiss(toast.id)}
        variant="soft"
      />
    </div>
  );
}
