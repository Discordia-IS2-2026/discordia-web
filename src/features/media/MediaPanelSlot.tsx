import { useSearchParams } from 'react-router-dom';

import type { Channel } from '@discordia/core';

import { MediaPanel } from './MediaPanel';
import { isServerMediaKind } from './mediaTabs';

interface MediaPanelSlotProps {
  channels: Channel[];
  serverId?: string;
  overlay?: boolean;
}

/**
 * La galería vive en la URL (`?media=image|video|file`), como la búsqueda: el
 * botón atrás la cierra y cambiar de pestaña queda en el historial.
 */
export function MediaPanelSlot({ channels, serverId, overlay = false }: MediaPanelSlotProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = searchParams.get('media');
  if (!serverId || !isServerMediaKind(kind)) return null;

  return (
    <MediaPanel
      channels={channels}
      key={serverId}
      kind={kind}
      onKindChange={(next) => setSearchParams({ media: next })}
      overlay={overlay}
      serverId={serverId}
    />
  );
}
