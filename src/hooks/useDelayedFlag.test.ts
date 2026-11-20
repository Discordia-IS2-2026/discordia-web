import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDelayedFlag } from './useDelayedFlag';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useDelayedFlag', () => {
  it('un estado que dura menos que la demora nunca se muestra (cambio de canal)', () => {
    const { result, rerender } = renderHook(({ active }) => useDelayedFlag(active, 1500), {
      initialProps: { active: true },
    });
    expect(result.current).toBe(false);

    act(() => vi.advanceTimersByTime(200));
    rerender({ active: false });

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toBe(false);
  });

  it('si se sostiene, se muestra pasada la demora y se oculta en el acto al volver', () => {
    const { result, rerender } = renderHook(({ active }) => useDelayedFlag(active, 1500), {
      initialProps: { active: true },
    });

    act(() => vi.advanceTimersByTime(1500));
    expect(result.current).toBe(true);

    rerender({ active: false });
    expect(result.current).toBe(false);
  });
});
