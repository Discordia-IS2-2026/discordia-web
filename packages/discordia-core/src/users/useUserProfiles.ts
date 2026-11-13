import { useEffect, useMemo, useState } from 'react';

import { usersApi } from '../api/users';
import { MAX_USER_IDS_PER_REQUEST } from '../api/users';
import type { PublicUser } from '../types/user';

// Cache compartida entre canales: cada id se pide una sola vez por carga de la
// pagina y todos los componentes montados se enteran cuando llegan perfiles.
const profiles = new Map<string, PublicUser>();
// Ids ya pedidos (en vuelo o resueltos, existan o no) para no repetir requests.
const requested = new Set<string>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export function clearUserProfilesCache(): void {
  profiles.clear();
  requested.clear();
}

/**
 * Actualiza un perfil que ya esta en cache (por ejemplo, al guardar el perfil
 * propio) para que las listas de miembros reflejen el cambio sin recargar.
 */
export function updateCachedUserProfile(
  id: string,
  patch: Partial<PublicUser>,
): void {
  const current = profiles.get(id);
  if (!current) return;
  profiles.set(id, { ...current, ...patch });
  notify();
}

function fetchMissing(ids: string[]): void {
  const missing = ids.filter((id) => !requested.has(id));
  if (missing.length === 0) return;
  missing.forEach((id) => requested.add(id));

  for (let i = 0; i < missing.length; i += MAX_USER_IDS_PER_REQUEST) {
    const chunk = missing.slice(i, i + MAX_USER_IDS_PER_REQUEST);
    // Promise.resolve().then(...) convierte tambien los errores sincronicos (p. ej.
    // sin sesion) en rechazos, para que nunca rompan el render.
    Promise.resolve()
      .then(() => usersApi.getByIds(chunk))
      .then((users) => {
        if (!Array.isArray(users)) throw new Error('Respuesta inesperada de /users');
        users.forEach((user) => profiles.set(user.id, user));
        notify();
      })
      .catch(() => {
        // Se liberan para reintentar en el proximo render que los necesite.
        chunk.forEach((id) => requested.delete(id));
      });
  }
}

/**
 * Resuelve los perfiles publicos de `ids` contra discordia-users. Devuelve un
 * mapa id -> perfil con los que ya se conocen; los que faltan se piden en lote
 * y el componente se re-renderiza cuando llegan.
 */
export function useUserProfiles(ids: readonly string[]): Record<string, PublicUser> {
  const [version, setVersion] = useState(0);
  const key = useMemo(() => Array.from(new Set(ids)).sort().join(','), [ids]);

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (key) fetchMissing(key.split(','));
  }, [key]);

  return useMemo(() => {
    const result: Record<string, PublicUser> = {};
    if (!key) return result;
    for (const id of key.split(',')) {
      const profile = profiles.get(id);
      if (profile) result[id] = profile;
    }
    return result;
    // `version` fuerza el recalculo cuando llegan perfiles nuevos a la cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
}