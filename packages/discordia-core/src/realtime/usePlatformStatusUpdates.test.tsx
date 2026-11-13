import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { NotificationEventsContext } from './NotificationEventsContext';
import type { NotificationEventListeners } from './NotificationEventsContext';
import { usePlatformStatusUpdates } from './usePlatformStatusUpdates';

it('escucha eventos, reconexión y foco sin polling, y limpia la suscripción', () => {
  let listeners: NotificationEventListeners = {};
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((value: NotificationEventListeners) => { listeners = value; return unsubscribe; });
  const callback = vi.fn();
  const timers = vi.spyOn(window, 'setInterval');
  const wrapper = ({ children }: { children: ReactNode }) => <NotificationEventsContext.Provider value={{ subscribe }}>{children}</NotificationEventsContext.Provider>;
  const { unmount, rerender } = renderHook(({ refresh }) => usePlatformStatusUpdates(refresh), { wrapper, initialProps: { refresh: callback } });
  act(() => { listeners.onPlatformStatusUpdated?.(); listeners.onConnect?.(); window.dispatchEvent(new Event('focus')); });
  expect(callback).toHaveBeenCalledTimes(3);
  const latest = vi.fn();
  rerender({ refresh: latest });
  act(() => listeners.onPlatformStatusUpdated?.());
  expect(latest).toHaveBeenCalledOnce();
  expect(subscribe).toHaveBeenCalledOnce();
  expect(timers).not.toHaveBeenCalled();
  unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event('focus'));
  expect(latest).toHaveBeenCalledOnce();
  timers.mockRestore();
});
