import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import { useChannelConversation } from './useChannelConversation';

const auth = {
  user: { id: 'actor', name: 'Actor', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
);
afterEach(() => vi.restoreAllMocks());

const UNTIL = '2026-11-14T12:10:00.000Z';
const timedOut = () =>
  new ApiError('member is timed out', 403, {
    error: { code: 'member_timed_out', message: 'member is timed out', until: UNTIL },
  });

const setup = async (options: Parameters<typeof useChannelConversation>[1] = {}) => {
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items: [],
    nextCursor: null,
    prevCursor: null,
  });
  const hook = renderHook(() => useChannelConversation('channel', options), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
};

describe('403 member_timed_out al escribir en un canal', () => {
  it('al enviar avisa con el until y sigue corriendo onSendForbidden (restaura el borrador)', async () => {
    vi.spyOn(messagesApi, 'send').mockRejectedValue(timedOut());
    const onMemberTimedOut = vi.fn();
    const onSendForbidden = vi.fn();
    const { result } = await setup({ canSend: true, onMemberTimedOut, onSendForbidden });
    await act(() => result.current.send('hola'));
    expect(onMemberTimedOut).toHaveBeenCalledWith(UNTIL);
    expect(onSendForbidden).toHaveBeenCalledWith('hola');
    expect(result.current.pending).toEqual([]);
  });

  it('al editar y al reaccionar avisa con el until y relanza el error', async () => {
    vi.spyOn(messagesApi, 'edit').mockRejectedValue(timedOut());
    vi.spyOn(messagesApi, 'addReaction').mockRejectedValue(timedOut());
    const onMemberTimedOut = vi.fn();
    const { result } = await setup({ onMemberTimedOut });
    await expect(act(() => result.current.edit('m1', 'editado'))).rejects.toBeInstanceOf(ApiError);
    await expect(act(() => result.current.toggleReaction('m1', '👍'))).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(onMemberTimedOut).toHaveBeenCalledTimes(2);
    expect(onMemberTimedOut).toHaveBeenNthCalledWith(1, UNTIL);
    expect(onMemberTimedOut).toHaveBeenNthCalledWith(2, UNTIL);
  });

  it('otro 403 (sin SEND_MESSAGES por un override) no lo confunde con el aislamiento', async () => {
    vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('forbidden', 403, { error: { code: 'forbidden', message: 'x' } }),
    );
    const onMemberTimedOut = vi.fn();
    const onSendForbidden = vi.fn();
    const { result } = await setup({ canSend: true, onMemberTimedOut, onSendForbidden });
    await act(() => result.current.send('hola'));
    expect(onMemberTimedOut).not.toHaveBeenCalled();
    expect(onSendForbidden).toHaveBeenCalledWith('hola');
  });
});
