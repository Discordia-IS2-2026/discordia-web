import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';

import { banErrorMessage } from './moderationErrors';
import { useModerationAction } from './useModerationAction';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useModerationAction', () => {
  it('pide confirmación, ejecuta y avisa el éxito', async () => {
    const run = vi.fn().mockResolvedValue('ok');
    const onSuccess = vi.fn();
    const { result } = renderHook(() =>
      useModerationAction({ run, errorMessage: banErrorMessage, onSuccess }),
    );

    act(() => result.current.request('luna'));
    expect(result.current.status).toBe('confirming');
    expect(run).not.toHaveBeenCalled();

    await act(() => result.current.confirm());
    expect(run).toHaveBeenCalledWith('luna');
    expect(onSuccess).toHaveBeenCalledWith('luna', 'ok');
    expect(result.current.isOpen).toBe(false);
  });

  it('mientras está en curso no se puede cancelar ni repetir', async () => {
    const pending = deferred<void>();
    const run = vi.fn().mockReturnValue(pending.promise);
    const { result } = renderHook(() =>
      useModerationAction({ run, errorMessage: banErrorMessage }),
    );

    act(() => result.current.request('luna'));
    let first!: Promise<void>;
    act(() => {
      first = result.current.confirm();
    });
    expect(result.current.isPending).toBe(true);

    act(() => {
      void result.current.confirm();
      result.current.cancel();
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.current.isOpen).toBe(true);

    await act(async () => {
      pending.resolve();
      await first;
    });
    expect(result.current.isOpen).toBe(false);
  });

  it('traduce el error del backend y permite reintentar', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError('forbidden', 403, { detail: 'target has an equal or higher role' }),
      )
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() =>
      useModerationAction({ run, errorMessage: banErrorMessage }),
    );

    act(() => result.current.request('luna'));
    await act(() => result.current.confirm());
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe(
      'No podés moderar a alguien con un rol igual o superior al tuyo.',
    );
    expect(result.current.target).toBe('luna');

    await act(() => result.current.confirm());
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.current.isOpen).toBe(false);
  });

  it('descarta la respuesta si el componente ya se desmontó', async () => {
    const pending = deferred<void>();
    const onSuccess = vi.fn();
    const { result, unmount } = renderHook(() =>
      useModerationAction({ run: () => pending.promise, errorMessage: banErrorMessage, onSuccess }),
    );

    act(() => result.current.request('luna'));
    let confirmation!: Promise<void>;
    act(() => {
      confirmation = result.current.confirm();
    });
    unmount();
    pending.resolve();
    await confirmation;
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
