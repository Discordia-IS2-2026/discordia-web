import { useState } from 'react';
import type { MouseEvent, Ref } from 'react';

import { BellOffIcon } from '../../../components/BellOffIcon';
import { useContextMenuGesture } from '../../../hooks/useContextMenuGesture';
import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';

interface SidebarHeaderProps {
  name: string;
  bannerUrl?: string | null;
  muted: boolean;
  isMenuOpen: boolean;
  menuButtonRef: Ref<HTMLButtonElement>;
  onToggleMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Click derecho o mantener apretado el nombre: el mismo menú, donde se tocó. */
  onOpenMenuAt: (x: number, y: number) => void;
  onOpenAdmin?: () => void;
  /** Solo en el panel desplegable de móvil. */
  onClose?: () => void;
}

/**
 * Cabecera del servidor: nombre (sobre el banner si tiene, SCRUM-53), menú de
 * notificaciones, acceso a la administración y, en móvil, cerrar el panel.
 */
export function SidebarHeader({
  name,
  bannerUrl,
  muted,
  isMenuOpen,
  menuButtonRef,
  onToggleMenu,
  onOpenMenuAt,
  onOpenAdmin,
  onClose,
}: SidebarHeaderProps) {
  const menuGesture = useContextMenuGesture<HTMLButtonElement>((x, y) => onOpenMenuAt(x, y));
  // Un banner que no carga (URL vencida o caída del storage) deja la cabecera de siempre.
  const [failedBanner, setFailedBanner] = useState<string | null>(null);
  const banner = bannerUrl && bannerUrl !== failedBanner ? bannerUrl : null;

  return (
    <div
      className={cx(
        'relative flex shrink-0 items-center justify-between gap-2 border-b border-white/5 px-4',
        banner ? 'h-[136px] items-end overflow-hidden pb-3' : 'h-header',
      )}
      data-banner={banner ? '' : undefined}
    >
      {banner && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            alt=""
            className="h-full w-full object-cover"
            onError={() => setFailedBanner(banner)}
            src={banner}
          />
          <span className="absolute inset-0 bg-gradient-to-t from-surface via-surface/40 to-transparent" />
        </span>
      )}
      <button
        aria-expanded={isMenuOpen}
        aria-haspopup="menu"
        aria-label={`Opciones de ${name}`}
        className="relative flex min-w-0 items-center gap-1.5 rounded-lg text-left select-none focus-visible:outline-2 focus-visible:outline-primary-300 [-webkit-touch-callout:none]"
        {...menuGesture}
        onClick={onToggleMenu}
        ref={menuButtonRef}
        type="button"
      >
        <span className="truncate font-bold">{name}</span>
        {muted && <BellOffIcon className="shrink-0 text-fg-subtle" label="Silenciado" size={15} />}
        <Icon className="shrink-0 text-fg-subtle" name="chevron" size={16} />
      </button>
      <div className="relative flex items-center gap-1">
        {onOpenAdmin && (
          <IconButton
            icon="shield"
            label="Administrar servidor"
            onClick={onOpenAdmin}
            variant="soft"
          />
        )}
        {onClose && <IconButton icon="x" label="Cerrar canales" onClick={onClose} variant="soft" />}
      </div>
    </div>
  );
}
