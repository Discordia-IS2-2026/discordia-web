import type { ServerMediaKind } from '@discordia/core';

import type { IconName } from '../../ui/Icon';

/** Pestañas de la galería multimedia, en orden. */
export const MEDIA_TABS: { kind: ServerMediaKind; label: string; icon: IconName; empty: string }[] = [
  { kind: 'image', label: 'Imágenes', icon: 'image', empty: 'Todavía no se mandaron imágenes.' },
  { kind: 'video', label: 'Videos', icon: 'video', empty: 'Todavía no se mandaron videos.' },
  { kind: 'file', label: 'Archivos', icon: 'file', empty: 'Todavía no se mandaron archivos.' },
];

export const isServerMediaKind = (value: unknown): value is ServerMediaKind =>
  MEDIA_TABS.some((tab) => tab.kind === value);
