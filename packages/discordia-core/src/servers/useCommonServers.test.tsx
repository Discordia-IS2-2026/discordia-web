import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { serversApi } from '../api/servers';
import { useCommonServers } from './useCommonServers';

const common = [{ id: 'server-1', name: 'Discordia', iconUrl: null }];

describe('useCommonServers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('carga los servidores en comun', async () => {
    const listCommonServers = vi
      .spyOn(serversApi, 'listCommonServers')
      .mockResolvedValue({ data: common });

    const { result } = renderHook(() => useCommonServers('id-beto'));

    await waitFor(() => expect(result.current.servers).toEqual(common));
    expect(result.current.isLoading).toBe(false);
    expect(listCommonServers).toHaveBeenCalledWith('id-beto', expect.any(AbortSignal));
  });

  it('no consulta si esta deshabilitado', () => {
    const listCommonServers = vi.spyOn(serversApi, 'listCommonServers');

    const { result } = renderHook(() => useCommonServers('id-beto', false));

    expect(result.current.servers).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(listCommonServers).not.toHaveBeenCalled();
  });

  it('expone un error y permite reintentar', async () => {
    const listCommonServers = vi
      .spyOn(serversApi, 'listCommonServers')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ data: common });

    const { result } = renderHook(() => useCommonServers('id-beto'));

    await waitFor(() => expect(result.current.error).not.toBeNull());
    act(() => result.current.reload());

    await waitFor(() => expect(result.current.servers).toEqual(common));
    expect(listCommonServers).toHaveBeenCalledTimes(2);
  });
});
