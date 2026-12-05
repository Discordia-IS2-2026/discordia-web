import type { ReactNode } from 'react';

import { cx } from '../../ui/cx';
import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';
import { DESKTOP_QUERY, useMediaQuery } from '../../ui/useMediaQuery';

interface SettingsLayoutProps {
  /** Nombre accesible del panel (el <dialog>) y título de la cabecera en escritorio. */
  label: string;
  /** Arriba del menú lateral (escritorio): ícono o avatar. */
  identityIcon: ReactNode;
  identityTitle: string;
  identitySubtitle: string;
  /** El menú de secciones, vertical en escritorio y en fila en el celular. */
  nav: (orientation: 'vertical' | 'horizontal') => ReactNode;
  closeLabel: string;
  onClose: () => void;
  /** Mientras hay una acción en curso, ni la X ni Esc cierran. */
  busy?: boolean;
  /** Id del panel de la sección activa (las pestañas lo referencian). */
  panelId: string;
  /** Id de la pestaña activa: etiqueta el panel y lo remonta al cambiar de sección. */
  activeTabId: string;
  /**
   * Con relleno y ancho máximo (Administrar servidor). Sin él, el contenido trae su
   * propio contenedor (las páginas de ajustes de la cuenta).
   */
  padded?: boolean;
  children: ReactNode;
}

/**
 * Ajustes a pantalla completa (Administrar servidor, Ajustes de la cuenta): menú de
 * secciones a la izquierda con la identidad arriba, contenido a la derecha y una X
 * para salir. En el celular el menú pasa a una fila desplazable junto a la X.
 */
export function SettingsLayout({
  label,
  identityIcon,
  identityTitle,
  identitySubtitle,
  nav,
  closeLabel,
  onClose,
  busy = false,
  panelId,
  activeTabId,
  padded = true,
  children,
}: SettingsLayoutProps) {
  // Una sola lista de pestañas en el árbol: lateral en escritorio, fila en móvil.
  const isDesktop = useMediaQuery(DESKTOP_QUERY);

  return (
    <Modal busy={busy} dismissible={false} label={label} onClose={onClose} variant="fullscreen">
      <div className="flex h-full">
        {isDesktop && (
          <aside className="w-sidebar shrink-0 border-r border-white/5 p-6">
            <div className="mb-8 flex items-center gap-3">
              {identityIcon}
              <div className="min-w-0">
                <p className="truncate font-bold">{identityTitle}</p>
                <p className="text-xs text-fg-subtle">{identitySubtitle}</p>
              </div>
            </div>
            {nav('vertical')}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-header shrink-0 items-center gap-3 border-b border-white/5 px-4 md:px-8">
            {isDesktop ? (
              <h1 className="flex-1 text-lg font-bold">{label}</h1>
            ) : (
              <div className="min-w-0">{nav('horizontal')}</div>
            )}
            <IconButton
              className="ml-auto"
              disabled={busy}
              icon="x"
              label={closeLabel}
              onClick={onClose}
              variant="round"
            />
          </header>
          <div className={cx('min-h-0 flex-1 overflow-y-auto', padded && 'p-4 md:p-8')}>
            <div
              aria-labelledby={activeTabId}
              className={cx('animate-enter', padded && 'mx-auto max-w-[900px]')}
              id={panelId}
              key={activeTabId}
              role="tabpanel"
            >
              {children}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
