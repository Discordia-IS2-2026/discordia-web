import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { serversApi } from '../api/servers';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { subscribeChannelAccessChanges } from './channelAccessChanges';
import {
  MAX_TIMER_DELAY_MS,
  MEMBER_TIMEOUT_EXPIRY_MARGIN_MS,
  clearMyMemberTimeoutCache,
  refreshMyMemberTimeout,
  reportMemberTimedOut,
  useMyMemberTimeout,
} from './useMyMemberTimeout';

const SERVER = 's1';
const NOW = new Date('2026-11-14T12:00:00.000Z');

function Probe({ serverId = SERVER }: { serverId?: string }) {
  const timeout = useMyMemberTimeout(serverId);
  return (
    <span data-testid="state">
      {`${timeout.isTimedOut ? 'aislado' : 'libre'}:${timeout.timedOutUntil ?? '-'}`}
    </span>
  );
}

const state = () => screen.getByTestId('state').textContent;
/** Deja correr las promesas pendientes (fetch simulado) sin avanzar el reloj. */
const flush = () => act(async () => undefined);

describe('useMyMemberTimeout', () => {
  let getMine: MockInstance<typeof serversApi.getMyMemberTimeout>;
  const channelAccess = vi.fn();
  let unsubscribe: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    storeSession({
      user: {
        id: 'me',
        name: 'Me',
        email: 'me@x.test',
        role: 'user',
        created_at: NOW.toISOString(),
      },
      access_token: 'token',
      refresh_token: 'refresh',
      expires_in: 3600,
    });
    clearMyMemberTimeoutCache();
    getMine = vi.spyOn(serversApi, 'getMyMemberTimeout');
    channelAccess.mockReset();
    unsubscribe = subscribeChannelAccessChanges(SERVER, 'me', channelAccess);
  });

  afterEach(() => {
    unsubscribe();
    clearMyMemberTimeoutCache();
    getMine.mockRestore();
    removeStoredSession();
    vi.useRealTimers();
  });

  it('carga el estado al montar', async () => {
    getMine.mockResolvedValue({ timedOutUntil: null });
    render(<Probe />);
    await flush();
    expect(getMine).toHaveBeenCalledWith(SERVER);
    expect(state()).toBe('libre:-');
  });

  it('comparte un solo fetch entre varios componentes del mismo servidor', async () => {
    getMine.mockResolvedValue({ timedOutUntil: null });
    render(
      <>
        <Probe />
        <Probe />
      </>,
    );
    await flush();
    expect(getMine).toHaveBeenCalledTimes(1);
  });

  it('CA2: programa un timer al until (+1 s) que recarga el estado y los permisos de canales', async () => {
    const until = new Date(NOW.getTime() + 60_000).toISOString();
    getMine.mockResolvedValueOnce({ timedOutUntil: until });
    render(<Probe />);
    await flush();
    expect(state()).toBe(`aislado:${until}`);

    getMine.mockResolvedValueOnce({ timedOutUntil: null });
    await act(async () => {
      vi.advanceTimersByTime(60_000 + MEMBER_TIMEOUT_EXPIRY_MARGIN_MS - 1);
    });
    expect(getMine).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await flush();
    expect(getMine).toHaveBeenCalledTimes(2);
    expect(channelAccess).toHaveBeenCalledTimes(1);
    expect(state()).toBe('libre:-');
  });

  it('al vencer manda lo que diga servers (si lo re-aislaron, sigue aislado)', async () => {
    const until = new Date(NOW.getTime() + 60_000).toISOString();
    const later = new Date(NOW.getTime() + 3_600_000).toISOString();
    getMine.mockResolvedValueOnce({ timedOutUntil: until });
    render(<Probe />);
    await flush();
    getMine.mockResolvedValueOnce({ timedOutUntil: later });
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    await flush();
    expect(state()).toBe(`aislado:${later}`);
  });

  it('al desmontar limpia el timer: no vuelve a pedir nada', async () => {
    const until = new Date(NOW.getTime() + 60_000).toISOString();
    getMine.mockResolvedValue({ timedOutUntil: until });
    const view = render(<Probe />);
    await flush();
    view.unmount();
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(getMine).toHaveBeenCalledTimes(1);
    expect(channelAccess).not.toHaveBeenCalled();
  });

  it('al cambiar de servidor limpia el timer del anterior', async () => {
    const until = new Date(NOW.getTime() + 60_000).toISOString();
    getMine.mockResolvedValue({ timedOutUntil: until });
    const view = render(<Probe serverId={SERVER} />);
    await flush();
    getMine.mockResolvedValue({ timedOutUntil: null });
    view.rerender(<Probe serverId="s2" />);
    await flush();
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    // s1 al montar y s2 al cambiar; el timer de s1 ya no dispara.
    expect(getMine.mock.calls.map(([serverId]) => serverId)).toEqual([SERVER, 's2']);
  });

  it('acota el timer a 2^31-1 ms (límite de setTimeout) y reprograma', async () => {
    const farAway = new Date(NOW.getTime() + MAX_TIMER_DELAY_MS + 5_000).toISOString();
    getMine.mockResolvedValue({ timedOutUntil: farAway });
    const spy = vi.spyOn(globalThis, 'setTimeout');
    render(<Probe />);
    await flush();
    expect(spy.mock.calls.some(([, delay]) => delay === MAX_TIMER_DELAY_MS)).toBe(true);
    expect(spy.mock.calls.every(([, delay]) => (delay ?? 0) <= MAX_TIMER_DELAY_MS)).toBe(true);
    spy.mockRestore();
  });

  it('refreshMyMemberTimeout (evento member.timeout.changed) recarga el estado y los canales', async () => {
    getMine.mockResolvedValueOnce({ timedOutUntil: null });
    render(<Probe />);
    await flush();
    const until = new Date(NOW.getTime() + 600_000).toISOString();
    getMine.mockResolvedValueOnce({ timedOutUntil: until });
    await act(() => refreshMyMemberTimeout(SERVER));
    expect(state()).toBe(`aislado:${until}`);
    expect(channelAccess).toHaveBeenCalledTimes(1);
  });

  it('el 403 member_timed_out aplica el until ya, sin esperar el GET, y recarga los canales', async () => {
    getMine.mockResolvedValue({ timedOutUntil: null });
    render(<Probe />);
    await flush();
    const until = new Date(NOW.getTime() + 300_000).toISOString();
    act(() => reportMemberTimedOut(SERVER, until));
    expect(state()).toBe(`aislado:${until}`);
    expect(channelAccess).toHaveBeenCalledTimes(1);
    expect(getMine).toHaveBeenCalledTimes(1);
  });

  it('un GET en vuelo más viejo no pisa el estado del 403', async () => {
    let resolveFirst: (value: { timedOutUntil: string | null }) => void = () => undefined;
    getMine.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)));
    render(<Probe />);
    const until = new Date(NOW.getTime() + 300_000).toISOString();
    act(() => reportMemberTimedOut(SERVER, until));
    await act(async () => resolveFirst({ timedOutUntil: null }));
    expect(state()).toBe(`aislado:${until}`);
  });
});
