import { useLocation, useParams, useSearchParams } from 'react-router-dom';

import type { Channel } from '@discordia/core';

import { SearchPanel } from './SearchPanel';

interface SearchPanelSlotProps {
  channels: Channel[];
  /** Desde el layout (que no ve los parámetros de las rutas hijas). */
  serverId?: string;
  overlay?: boolean;
}

/**
 * La búsqueda vive en la URL (`?search=messages&q=…&authorId=…`): el botón
 * atrás la cierra y un link la comparte. Fuera de un servidor no hay búsqueda.
 */
export function SearchPanelSlot({
  channels,
  serverId: fromLayout,
  overlay = false,
}: SearchPanelSlotProps) {
  const params = useParams();
  const serverId = fromLayout ?? params.serverId;
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  if (!serverId || searchParams.get('search') !== 'messages') return null;

  return (
    <SearchPanel
      channels={channels}
      initialAuthorId={searchParams.get('authorId') ?? ''}
      initialText={searchParams.get('q') ?? ''}
      // Otra búsqueda (u otro servidor) arranca con el estado limpio.
      key={`${serverId}:${location.key}`}
      onSearch={(filters) => {
        const next = new URLSearchParams({ search: 'messages' });
        if (filters.q) next.set('q', filters.q);
        if (filters.authorId) next.set('authorId', filters.authorId);
        setSearchParams(next);
      }}
      overlay={overlay}
      serverId={serverId}
    />
  );
}
