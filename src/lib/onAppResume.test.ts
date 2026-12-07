import { expect, it, vi } from 'vitest';
import { onAppResume } from './onAppResume';

it('coalesces focus and visibility and suppresses duplicates until the refresh settles', async () => {
  let resolve!: () => void;
  const refresh = vi.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const stop = onAppResume(refresh);
  try {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledOnce();
    resolve();
    await new Promise((done) => setTimeout(done, 0));
    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(2);
    resolve();
  } finally {
    stop();
  }
});
it('disposes queued work before it can request data for another session', async () => {
  const refresh = vi.fn(async () => {});
  const stop = onAppResume(refresh);
  window.dispatchEvent(new Event('focus'));
  stop();
  await Promise.resolve();
  await Promise.resolve();
  expect(refresh).not.toHaveBeenCalled();
});
