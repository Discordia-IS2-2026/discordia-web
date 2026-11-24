import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import type { ServerTemplate, ServerTemplateId } from '../types/server';

/**
 * Plantillas para "Crear servidor". La fuente de verdad es discordia-servers
 * (`GET /servers/templates`); esto es solo el respaldo para dibujar las tarjetas
 * al instante y para cuando el pedido falla. Por eso no trae la estructura de
 * canales: esa se muestra solo cuando llega del backend.
 */
export const FALLBACK_SERVER_TEMPLATES: readonly ServerTemplate[] = [
  {
    id: 'custom',
    title: 'Crear mi plantilla',
    emoji: '🛠️',
    description: 'Empieza con #general y un canal de voz, y armá el resto a tu gusto.',
    uncategorized: [],
    categories: [],
  },
  {
    id: 'gaming',
    title: 'Juegos',
    emoji: '🎮',
    description: 'Información, canales de texto para clips y canales de voz para jugar.',
    uncategorized: [],
    categories: [],
  },
  {
    id: 'friends',
    title: 'A mis amigos',
    emoji: '💗',
    description: 'Canales para charlar, juegos y música, y salas de voz para pasar el rato.',
    uncategorized: [],
    categories: [],
  },
  {
    id: 'study',
    title: 'Grupo de estudio',
    emoji: '🍎',
    description: 'Reglas y recursos, canales para tareas e ideas y dos salas de estudio.',
    uncategorized: [],
    categories: [],
  },
  {
    id: 'school',
    title: 'Club escolar',
    emoji: '📚',
    description: 'Anuncios y recursos, canales para eventos y salas para reuniones.',
    uncategorized: [],
    categories: [],
  },
];

/** True si la plantilla trae su estructura de canales (vino del backend). */
export const hasTemplateStructure = (template: ServerTemplate): boolean =>
  template.uncategorized.length > 0 || template.categories.length > 0;

// El catálogo es fijo: se pide una vez por sesión y se comparte entre montajes.
let cachedTemplates: ServerTemplate[] | null = null;
let pendingTemplates: Promise<ServerTemplate[]> | null = null;

const loadTemplates = (): Promise<ServerTemplate[]> => {
  pendingTemplates ??= serversApi
    .listTemplates()
    .then((templates) => {
      cachedTemplates = templates;
      return templates;
    })
    .finally(() => {
      pendingTemplates = null;
    });
  return pendingTemplates;
};

/** Solo para tests: olvida el catálogo cacheado. */
export const clearServerTemplatesCache = (): void => {
  cachedTemplates = null;
  pendingTemplates = null;
};

export interface UseServerTemplatesResult {
  /** Del backend si ya llegaron; si no (cargando o con error), el respaldo. */
  templates: readonly ServerTemplate[];
  isLoading: boolean;
  /** True si el pedido falló y se están mostrando las del respaldo. */
  isFallback: boolean;
}

/**
 * Catálogo de plantillas para "Crear servidor". Nunca deja la pantalla vacía:
 * mientras carga o si falla, devuelve `FALLBACK_SERVER_TEMPLATES` (mismos ids,
 * así que crear con cualquiera sigue funcionando).
 */
export function useServerTemplates(): UseServerTemplatesResult {
  const [templates, setTemplates] = useState<ServerTemplate[] | null>(cachedTemplates);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (cachedTemplates) return;
    let active = true;
    loadTemplates()
      .then((loaded) => {
        if (active) setTemplates(loaded);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return {
    templates: templates ?? FALLBACK_SERVER_TEMPLATES,
    isLoading: !templates && !failed,
    isFallback: !templates && failed,
  };
}

export const findServerTemplate = (
  templates: readonly ServerTemplate[],
  id: ServerTemplateId,
): ServerTemplate =>
  templates.find((template) => template.id === id) ??
  FALLBACK_SERVER_TEMPLATES.find((template) => template.id === id) ??
  FALLBACK_SERVER_TEMPLATES[0];

/**
 * Paso "¿Para quién es?": solo ayuda a entender el flujo y propone un nombre.
 * No se envía al backend.
 */
export type ServerAudience = 'community' | 'friends';

/** Nombre sugerido para el paso de personalizar ("Servidor de Ana"). */
export const suggestedServerName = (
  userName: string | null | undefined,
  audience: ServerAudience | null,
): string => {
  const owner = userName?.trim();
  if (!owner) return '';
  return (audience === 'community' ? `Comunidad de ${owner}` : `Servidor de ${owner}`).slice(
    0,
    100,
  );
};
