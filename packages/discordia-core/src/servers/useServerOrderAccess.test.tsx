import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serversApi } from '../api/servers';
import { AuthContext } from '../auth/AuthContext';
import type { AuthContextValue } from '../types/auth';
import type { DefaultPermissions } from '../types/server';
import { useServerOrderAccess } from './useServerOrderAccess';

const permissions = (allowed: boolean): DefaultPermissions => ({
  serverId: 'server',
  permissions: ['VIEW_CHANNEL'],
  canManage: allowed,
  actorPermissions: allowed ? ['ADMINISTRATOR'] : ['VIEW_CHANNEL'],
});
function setup(actor = 'admin', ownerId = 'owner') {
  let userId = actor;
  function Wrapper({ children }: { children: ReactNode }) {
    const value: AuthContextValue = {
      user: { id: userId, name: userId, email: 'test@example.test', role: 'user', created_at: '' },
      accessToken: 'test',
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    };
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
  }
  const hook = renderHook(() => useServerOrderAccess('server', ownerId), { wrapper: Wrapper });
  return {
    ...hook,
    switchUser: (id: string) => {
      userId = id;
      hook.rerender();
    },
  };
}
afterEach(() => vi.restoreAllMocks());

describe('current server order administration', () => {
  it.each([true, false])('uses effective administration from Servers (%s)', async (allowed) => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(allowed));
    const hook = setup();
    await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(hook.result.current.canReorder).toBe(allowed));
  });
  it('refetches before a save and removes revoked access', async () => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    const hook = setup();
    await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
    lookup.mockResolvedValue(permissions(false));
    await act(async () => {
      expect(await hook.result.current.verify()).toBe(false);
    });
    expect(hook.result.current.canReorder).toBe(false);
    expect(lookup).toHaveBeenCalledTimes(2);
  });
  it('fails closed if current permissions cannot be verified', async () => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    const hook = setup();
    await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
    lookup.mockRejectedValue(new Error('network unavailable'));
    await act(async () => {
      await expect(hook.result.current.verify()).rejects.toThrow('network unavailable');
    });
    expect(hook.result.current.canReorder).toBe(false);
  });
  it('rejects a permissions response belonging to another server', async () => {
    vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
      ...permissions(true),
      serverId: 'other',
    });
    const hook = setup();
    await act(async () => {
      expect(await hook.result.current.verify()).toBe(false);
    });
    expect(hook.result.current.canReorder).toBe(false);
  });
  it('never restores an older grant after a newer request revokes access', async () => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    const hook = setup();
    await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
    let resolveOld!: (value: DefaultPermissions) => void;
    lookup.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const older = hook.result.current.verify();
    lookup.mockResolvedValue(permissions(false));
    await act(async () => {
      await hook.result.current.verify();
    });
    await act(async () => {
      resolveOld(permissions(true));
      expect(await older).toBe(false);
    });
    expect(hook.result.current.canReorder).toBe(false);
  });
  it('does not reuse an administrator grant when the authenticated user changes', async () => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    const hook = setup();
    await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
    lookup.mockResolvedValue(permissions(false));
    act(() => hook.switchUser('member'));
    expect(hook.result.current.canReorder).toBe(false);
    await waitFor(() => expect(lookup).toHaveBeenCalledTimes(2));
  });
  it('refreshes grants when the web window regains focus', async () => {
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    const hook = setup();
    await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
    lookup.mockResolvedValue(permissions(false));
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(hook.result.current.canReorder).toBe(false));
  });

  it.each([
    { add: false, remove: false },
    { add: true, remove: false },
    { add: false, remove: true },
  ])('works without browser focus APIs (add: $add, remove: $remove)', async ({ add, remove }) => {
    const originalAdd = Object.getOwnPropertyDescriptor(window, 'addEventListener');
    const originalRemove = Object.getOwnPropertyDescriptor(window, 'removeEventListener');
    const addListener = vi.fn();
    const removeListener = vi.fn();
    const lookup = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(true));
    Object.defineProperty(window, 'addEventListener', {
      configurable: true,
      value: add ? addListener : undefined,
    });
    Object.defineProperty(window, 'removeEventListener', {
      configurable: true,
      value: remove ? removeListener : undefined,
    });
    try {
      const hook = setup();
      await waitFor(() => expect(hook.result.current.canReorder).toBe(true));
      expect(lookup).toHaveBeenCalledTimes(1);
      const signal = lookup.mock.calls[0]![1];
      hook.unmount();
      expect(signal?.aborted).toBe(true);
      expect(addListener).not.toHaveBeenCalled();
      expect(removeListener).not.toHaveBeenCalled();
    } finally {
      if (originalAdd) Object.defineProperty(window, 'addEventListener', originalAdd);
      else Reflect.deleteProperty(window, 'addEventListener');
      if (originalRemove) Object.defineProperty(window, 'removeEventListener', originalRemove);
      else Reflect.deleteProperty(window, 'removeEventListener');
    }
  });
});
