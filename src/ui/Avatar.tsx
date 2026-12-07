import { useState } from 'react';

import { cx } from './cx';
import { initialsOf, toneFor } from './avatarTone';
import { presenceColor } from './presenceColor';
import type { AvatarTone } from './avatarTone';
import type { Presence } from './presenceColor';

export type { Presence };

const sizes = {
  // Citas y encabezados chicos (p. ej. la cita de una respuesta).
  xs: 'h-4 w-4 text-[8px] rounded-full',
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-10 w-10 text-sm rounded-xl',
  lg: 'h-16 w-16 text-xl rounded-avatar-xl',
  xl: 'h-24 w-24 text-3xl rounded-avatar-2xl',
} as const;

const dots = {
  xs: '-bottom-0.5 -right-0.5 h-2 w-2 border',
  sm: '-bottom-0.5 -right-0.5 h-3 w-3 border-2',
  md: '-bottom-0.5 -right-0.5 h-3.5 w-3.5 border-[3px]',
  lg: 'bottom-0 right-0 h-4 w-4 border-[3px]',
  xl: 'bottom-1 right-1 h-5 w-5 border-4',
} as const;

interface AvatarProps {
  name: string;
  /** Id estable del usuario o servidor: define el tono del degradado. */
  id?: string;
  src?: string | null;
  size?: keyof typeof sizes;
  /** 'none': sin degradado, el fondo lo pone className (p. ej. baneados en gris). */
  tone?: AvatarTone | 'none';
  /** Cantidad máxima de iniciales (los servidores usan 2: "NC"). */
  initials?: number;
  presence?: Presence;
  /** Color del borde del punto de presencia: el mismo fondo sobre el que está el avatar. */
  presenceRing?: string;
  className?: string;
}

/** Avatar con imagen o iniciales sobre un degradado estable por id. Decorativo. */
export function Avatar({
  name,
  id,
  src,
  size = 'md',
  tone,
  initials = 1,
  presence,
  presenceRing = 'border-surface',
  className,
}: AvatarProps) {
  // Una foto que no carga (URL vencida, storage caído) vuelve a las iniciales.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const image = src && src !== failedSrc ? src : null;
  return (
    <span
      aria-hidden="true"
      className={cx(
        'relative grid shrink-0 place-items-center font-bold text-fg',
        sizes[size],
        !image && tone !== 'none' && (tone ?? toneFor(id ?? name)),
        className,
      )}
    >
      {image ? (
        <img
          alt=""
          onError={() => setFailedSrc(image)}
          className="absolute inset-0 h-full w-full rounded-[inherit] object-cover"
          referrerPolicy="no-referrer"
          src={image}
        />
      ) : (
        initialsOf(name, initials)
      )}
      {presence && <PresenceDot presence={presence} ring={presenceRing} size={size} />}
    </span>
  );
}

/** Punto de estado sobre la esquina de una foto (posicionar el contenedor como `relative`). */
export function PresenceDot({
  presence,
  size,
  ring = 'border-surface',
}: {
  presence: Presence;
  size: keyof typeof dots;
  ring?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx('absolute rounded-full', dots[size], presenceColor[presence], ring)}
    />
  );
}
