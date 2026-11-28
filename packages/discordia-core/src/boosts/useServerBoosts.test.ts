import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '../api/client';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { boostsApi } from './api';
import type { BoostMutation, ServerBoosts } from './types';
import { useServerBoosts } from './useServerBoosts';

const summary = (serverId: string, boostCount: number, level: ServerBoosts['level']) =>
  ({
    serverId,
    boostCount,
    level,
    benefits: { emojiCapacity: 50, customBanner: false },
    nextLevel: null,
    levels: [],
    myBoosts: [],
  }) satisfies ServerBoosts;

beforeEach(() =>
  storeSession({
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    user: { id: 'me', name: 'Me', email: 'me@discordia.test', role: 'user', created_at: '' },
  } as Parameters<typeof storeSession>[0]),
);

afterEach(() => {
  vi.restoreAllMocks();
  removeStoredSession();
});

describe('useServerBoosts', () => {
  it('loads the level and follows boosts made from anywhere in the app', async () => {
    const load = vi.fn().mockResolvedValue(summary('s1', 4, 0));
    const { result } = renderHook(() => useServerBoosts('s1', load));
    await waitFor(() => expect(result.current?.boostCount).toBe(4));

    const boosted: BoostMutation = { ...summary('s1', 5, 1), boostId: 'b', levelChanged: true };
    vi.spyOn(apiClient, 'post').mockResolvedValue(boosted);
    await act(() => boostsApi.boost('s1'));
    expect(result.current?.level).toBe(1);

    // Un cambio de otro servidor no lo toca.
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ ...boosted, serverId: 's2', level: 0 });
    await act(() => boostsApi.withdraw('s2', 'b'));
    expect(result.current?.level).toBe(1);
  });

  it('stays null when the boosts cannot be loaded or there is no server', async () => {
    const load = vi.fn().mockRejectedValue(new Error('down'));
    const { result } = renderHook(() => useServerBoosts('s1', load));
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(result.current).toBeNull();
    const none = renderHook(() => useServerBoosts(null, load));
    expect(none.result.current).toBeNull();
  });
});
