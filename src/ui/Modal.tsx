import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';

import { useLightDismiss } from '../hooks/useLightDismiss';
import { cx } from './cx';

const variants = {
  /** Confirmaciones y formularios cortos. */
  dialog:
    'm-auto w-[calc(100%-2rem)] max-w-[440px] rounded-dialog border border-white/10 bg-surface-raised p-6 shadow-2xl animate-card-in backdrop:bg-black/60 backdrop:backdrop-blur-sm',
  /** Hojas grandes con cabecera propia (perfil). */
  sheet:
    'm-auto w-[calc(100%-2rem)] max-w-[600px] overflow-hidden rounded-sheet border border-white/10 bg-surface-sunken p-0 shadow-2xl animate-card-in backdrop:bg-black/60 backdrop:backdrop-blur-md',
  /** Hoja ancha que en pantallas chicas ocupa todo (Premium). */
  wide: 'm-0 h-[var(--app-height,100dvh)] max-h-none w-screen max-w-none overflow-hidden border-0 bg-surface-sunken p-0 shadow-2xl animate-card-in backdrop:bg-black/60 backdrop:backdrop-blur-md md:m-auto md:h-auto md:max-h-[92dvh] md:w-[calc(100%-2rem)] md:max-w-[720px] md:rounded-sheet md:border md:border-white/10',
  /** Visor de imágenes: pantalla completa sobre fondo oscuro (el contenido maneja el cierre). */
  lightbox:
    'm-0 h-[var(--app-height,100dvh)] max-h-none w-screen max-w-none border-0 bg-black/85 p-0 backdrop:bg-black/40 backdrop:backdrop-blur-sm',
  /** Pantalla completa (administración del servidor). */
  fullscreen:
    'm-0 h-[var(--app-height,100dvh)] max-h-none w-screen max-w-none border-0 bg-surface-sunken p-0 animate-panel-in backdrop:bg-transparent',
} as const;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const isVisible = (element: HTMLElement) => element.checkVisibility?.() ?? true;

/** El primer `[data-autofocus]` visible y, si no hay, el primer control enfocable. */
function firstFocusTarget(dialog: HTMLElement): HTMLElement | null {
  const preferred = [...dialog.querySelectorAll<HTMLElement>('[data-autofocus]')].find(isVisible);
  return preferred ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
}

interface ModalProps {
  onClose: () => void;
  children: ReactNode;
  variant?: keyof typeof variants;
  /** Id del título visible; si no hay título visible, usar `label`. */
  labelledBy?: string;
  label?: string;
  describedBy?: string;
  /** Mientras hay una acción en curso, ni Esc ni el fondo cierran el modal. */
  busy?: boolean;
  /** Cerrar al hacer clic en el fondo. */
  dismissible?: boolean;
  /** Elemento que recibe el foco al abrir; por defecto, `[data-autofocus]` o el primero enfocable. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/**
 * Modal sobre <dialog> nativo: el resto de la página queda inerte, Esc cierra,
 * Tab y Shift+Tab quedan atrapados adentro y al cerrar el foco vuelve a donde
 * estaba. Se monta abierto: para cerrarlo, el padre lo desmonta en onClose.
 */
export function Modal({
  onClose,
  children,
  variant = 'dialog',
  labelledBy,
  label,
  describedBy,
  busy = false,
  dismissible = true,
  initialFocus,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const requestClose = () => {
    if (!busyRef.current) onClose();
  };
  const lightDismiss = useLightDismiss<HTMLDialogElement>(requestClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    const target = initialFocus?.current ?? (dialog && firstFocusTarget(dialog));
    target?.focus();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
    // Solo al montar: el foco inicial no se recalcula en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Esc cierra; Tab y Shift+Tab circulan dentro del modal (el navegador ya
  // vuelve inerte el resto de la página, pero Tab saldría a su barra).
  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') {
      // Un menú o selector de adentro ya usó el Escape: no cierra el modal.
      if (event.defaultPrevented) return;
      // preventDefault evita además el `cancel` nativo (no cierra dos veces) y
      // stopPropagation que un modal anidado cierre también al de abajo.
      event.preventDefault();
      event.stopPropagation();
      requestClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => !element.closest('[hidden], [inert]'),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <dialog
      {...(dismissible ? lightDismiss : {})}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={cx('text-fg backdrop:animate-scrim-in', variants[variant], className)}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
    >
      {children}
    </dialog>
  );
}
