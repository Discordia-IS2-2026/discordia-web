import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { usersApi } from '../api/users';
import { usePublicProfile } from './usePublicProfile';

const beto = {
  id: 'id-beto',
  name: 'Beto Gomez',
  avatar_url: 'https://media.discordia.test/beto.png',
  bio: 'Descripcion publica',
};

describe('usePublicProfile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('carga el perfil publico', async () => {
    const getPublicProfile = vi
      .spyOn(usersApi, 'getPublicProfile')
      .mockResolvedValue(beto);

    const { result } = renderHook(() => usePublicProfile('id-beto'));

    await waitFor(() => expect(result.current.profile?.name).toBe('Beto Gomez'));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.notFound).toBe(false);
    expect(getPublicProfile).toHaveBeenCalledWith('id-beto', expect.any(AbortSignal));
  });

  it('marca notFound cuando el perfil no esta disponible', async () => {
    vi.spyOn(usersApi, 'getPublicProfile').mockRejectedValue(
      new ApiError('El perfil no está disponible.', 404, null),
    );

    const { result } = renderHook(() => usePublicProfile('id-inexistente'));

    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.profile).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('expone un error de red y permite reintentar', async () => {
    const getPublicProfile = vi
      .spyOn(usersApi, 'getPublicProfile')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(beto);

    const { result } = renderHook(() => usePublicProfile('id-beto'));

    await waitFor(() => expect(result.current.error).not.toBeNull());
    act(() => result.current.reload());

    await waitFor(() => expect(result.current.profile?.name).toBe('Beto Gomez'));
    expect(getPublicProfile).toHaveBeenCalledTimes(2);
  });

  it('no pide nada sin userId', () => {
    const getPublicProfile = vi.spyOn(usersApi, 'getPublicProfile');

    const { result } = renderHook(() => usePublicProfile(null));

    expect(result.current.isLoading).toBe(false);
    expect(getPublicProfile).not.toHaveBeenCalled();
  });
});
