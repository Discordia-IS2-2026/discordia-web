import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRoleSuccessToast } from './useRoleSuccessToast';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('replaces confirmations rather than stacking them, restarting the four-second lifetime', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useRoleSuccessToast('server-a'));
  act(() => result.current.show('Rol creado'));
  act(() => vi.advanceTimersByTime(3000));
  act(() => result.current.show('Permisos guardados'));
  expect(vi.getTimerCount()).toBe(1);
  act(() => vi.advanceTimersByTime(3999));
  expect(result.current.notification?.message).toBe('Permisos guardados');
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.notification).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it('clears the confirmation and its timer on interaction, server changes and unmount', () => {
  vi.useFakeTimers();
  const view = renderHook(({ serverId }) => useRoleSuccessToast(serverId), {
    initialProps: { serverId: 'server-a' },
  });
  act(() => view.result.current.show('Rol creado'));
  act(() => view.result.current.clear());
  expect(view.result.current.notification).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  act(() => view.result.current.show('Permisos guardados'));
  view.rerender({ serverId: 'server-b' });
  expect(view.result.current.notification).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  act(() => view.result.current.show('Orden de roles guardado'));
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
