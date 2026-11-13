import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearUserProfilesCache,
  updateCachedUserProfile,
  usersApi,
  useUserProfiles,
} from '@discordia/core';

const ana = { id: 'id-ana', name: 'Ana Perez', avatar_url: null };
const beto = { id: 'id-beto', name: 'Beto Gomez', avatar_url: null };

describe('useUserProfiles', () => {
  beforeEach(() => {
    clearUserProfilesCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pide los ids faltantes en un solo lote y devuelve los perfiles', async () => {
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([ana, beto]);

    const { result } = renderHook(() => useUserProfiles(['id-ana', 'id-beto', 'id-ana']));

    await waitFor(() => expect(result.current['id-beto']?.name).toBe('Beto Gomez'));
    expect(result.current['id-ana']?.name).toBe('Ana Perez');
    expect(getByIds).toHaveBeenCalledTimes(1);
    expect(getByIds.mock.calls[0][0].sort()).toEqual(['id-ana', 'id-beto']);
  });

  it('actualiza en el acto el estado personalizado de un perfil cacheado', async () => {
    vi.spyOn(usersApi, 'getByIds').mockResolvedValue([ana]);

    const { result } = renderHook(() => useUserProfiles(['id-ana']));
    await waitFor(() => expect(result.current['id-ana']).toBeDefined());

    act(() => {
      updateCachedUserProfile('id-ana', { custom_status: 'En llamada' });
    });

    expect(result.current['id-ana']?.custom_status).toBe('En llamada');
  });

  it('no vuelve a pedir ids que ya estan en cache', async () => {
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([ana]);

    const first = renderHook(() => useUserProfiles(['id-ana']));
    await waitFor(() => expect(first.result.current['id-ana']).toBeDefined());

    const second = renderHook(() => useUserProfiles(['id-ana']));

    expect(second.result.current['id-ana']?.name).toBe('Ana Perez');
    expect(getByIds).toHaveBeenCalledTimes(1);
  });

  it('actualiza cuando llega un perfil pedido antes de que cambie la lista de ids', async () => {
    let resolveAna: (users: (typeof ana)[]) => void = () => undefined;
    const getByIds = vi
      .spyOn(usersApi, 'getByIds')
      .mockImplementationOnce(() => new Promise((resolve) => (resolveAna = resolve)))
      .mockResolvedValueOnce([beto]);

    const { result, rerender } = renderHook(({ ids }) => useUserProfiles(ids), {
      initialProps: { ids: ['id-ana'] },
    });
    rerender({ ids: ['id-ana', 'id-beto'] });
    await waitFor(() => expect(getByIds).toHaveBeenCalledTimes(2));
    resolveAna([ana]);

    await waitFor(() => expect(result.current['id-ana']?.name).toBe('Ana Perez'));
    await waitFor(() => expect(result.current['id-beto']?.name).toBe('Beto Gomez'));
  });

  it('si el request falla no rompe y permite reintentar', async () => {
    const getByIds = vi
      .spyOn(usersApi, 'getByIds')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([ana]);

    const first = renderHook(() => useUserProfiles(['id-ana']));
    await waitFor(() => expect(getByIds).toHaveBeenCalledTimes(1));
    expect(first.result.current).toEqual({});
    first.unmount();

    const second = renderHook(() => useUserProfiles(['id-ana']));
    await waitFor(() => expect(second.result.current['id-ana']?.name).toBe('Ana Perez'));
    expect(getByIds).toHaveBeenCalledTimes(2);
  });
});
