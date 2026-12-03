/** Focus and visibility often describe the same transition. Share one in-flight refresh. */
export function onAppResume(refresh: () => Promise<unknown>) {
  let queued = false,
    running = false,
    disposed = false;
  const resume = () => {
    if (document.visibilityState !== 'visible' || queued || running || disposed) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (disposed) return;
      running = true;
      void Promise.resolve()
        .then(refresh)
        .catch(() => {})
        .finally(() => {
          running = false;
        });
    });
  };
  window.addEventListener('focus', resume);
  document.addEventListener('visibilitychange', resume);
  return () => {
    disposed = true;
    window.removeEventListener('focus', resume);
    document.removeEventListener('visibilitychange', resume);
  };
}
