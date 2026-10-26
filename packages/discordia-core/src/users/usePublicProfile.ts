import { useCallback, useEffect, useState } from 'react';

import { ApiError } from '../api/client';
import { usersApi } from '../api/users';
import { getUserErrorMessage } from '../api/userError';
import type { PublicUserProfile } from '../types/user';

export interface UsePublicProfileResult {
  profile: PublicUserProfile | null;
  isLoading: boolean;
  /** El perfil no existe o no esta disponible (404). */
  notFound: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Perfil publico individual de otro usuario (CA1). No trae email ni datos
 * privados: solo nombre, foto y descripcion.
 */
export function usePublicProfile(
  userId: string | null | undefined,
): UsePublicProfileResult {
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(userId));
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setIsLoading(false);
      setNotFound(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setNotFound(false);
    setError(null);

    usersApi
      .getPublicProfile(userId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setProfile(data);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setProfile(null);
        if (caught instanceof ApiError && caught.status === 404) {
          setNotFound(true);
          return;
        }
        setError(getUserErrorMessage(caught, 'No pudimos cargar este perfil.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [userId, revision]);

  const reload = useCallback(() => setRevision((current) => current + 1), []);

  return { profile, isLoading, notFound, error, reload };
}
