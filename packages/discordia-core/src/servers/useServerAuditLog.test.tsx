import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import type { AuditLogEntry, AuditLogPage } from '../types/auditLog';
import { useServerAuditLog } from './useServerAuditLog';

const entry = (id: string): AuditLogEntry => ({
  id,
  action: 'SERVER_BANNED',
  actorId: 'actor',
  userId: 'target',
  occurredAt: '2026-11-27T12:00:00Z',
  reason: null,
  until: null,
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('loads pages without duplicates, retains data on transient failure and clears it on denied access', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValueOnce({ data: [entry('a')], nextCursor: 'next' })
    .mockResolvedValueOnce({ data: [entry('a'), entry('b')], nextCursor: null });
  const { result } = renderHook(() => useServerAuditLog('server'));
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  await act(() => result.current.loadMore());
  expect(result.current.entries.map(({ id }) => id)).toEqual(['a', 'b']);
  expect(api).toHaveBeenLastCalledWith('server', 'next', expect.any(AbortSignal), {
    action: '',
    actorId: '',
    userId: '',
    order: 'desc',
  });
  api.mockRejectedValueOnce(new ApiError('unavailable', 503, null));
  await act(() => result.current.reload());
  expect(result.current.entries).toHaveLength(2);
  expect(result.current.error).toContain('No se pudo cargar');
  api.mockRejectedValueOnce(new ApiError('forbidden', 403, null));
  await act(() => result.current.reload());
  expect(result.current.entries).toEqual([]);
  expect(result.current.accessDenied).toBe(true);
  expect(result.current.error).toContain('No tenés permiso');
});

it('does not fetch before permissions are granted and aborts and hides data when access is disabled', async () => {
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValue({ data: [entry('private')], nextCursor: 'next' });
  const { result, rerender } = renderHook(
    ({ enabled }) => useServerAuditLog('server', {}, enabled),
    { initialProps: { enabled: false } },
  );
  expect(result.current.isLoading).toBe(false);
  await act(() => result.current.reload());
  expect(api).not.toHaveBeenCalled();
  rerender({ enabled: true });
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  api.mockImplementationOnce(() => new Promise(() => {}));
  act(() => {
    void result.current.loadMore();
  });
  const pending = api.mock.calls.at(-1)![2]!;
  rerender({ enabled: false });
  expect(pending.aborted).toBe(true);
  expect(result.current.entries).toEqual([]);
  expect(result.current.hasMore).toBe(false);
  expect(result.current.isLoading).toBe(false);
});

it('aborts old filters, clears their cursor and never merges their records into new results', async () => {
  let resolveOld!: (page: AuditLogPage) => void;
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockResolvedValueOnce({ data: [entry('old')], nextCursor: 'old-cursor' })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce({ data: [entry('filtered')], nextCursor: null });
  const { result, rerender } = renderHook(
    ({ action, order }) => useServerAuditLog('server', { action, order }),
    { initialProps: { action: '', order: 'desc' as 'asc' | 'desc' } },
  );
  await waitFor(() => expect(result.current.hasMore).toBe(true));
  act(() => {
    void result.current.loadMore();
  });
  const oldSignal = api.mock.calls[1][2]!;
  rerender({ action: 'SERVER_KICKED', order: 'asc' });
  expect(oldSignal.aborted).toBe(true);
  await waitFor(() => expect(result.current.entries[0]?.id).toBe('filtered'));
  expect(api).toHaveBeenLastCalledWith('server', undefined, expect.any(AbortSignal), {
    action: 'SERVER_KICKED',
    actorId: '',
    userId: '',
    order: 'asc',
  });
  await act(async () => resolveOld({ data: [entry('stale')], nextCursor: 'stale-cursor' }));
  expect(result.current.entries.map((item) => item.id)).toEqual(['filtered']);
  expect(result.current.hasMore).toBe(false);
});

it('aborts requests on server changes/unmount and ignores stale responses', async () => {
  let resolveFirst!: (page: AuditLogPage) => void;
  const api = vi
    .spyOn(serversApi, 'listAuditLog')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValueOnce({ data: [entry('new')], nextCursor: null });
  const { result, rerender, unmount } = renderHook(({ id }) => useServerAuditLog(id), {
    initialProps: { id: 'old' },
  });
  const signal = api.mock.calls[0][2]!;
  rerender({ id: 'new' });
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(result.current.entries[0]?.id).toBe('new'));
  await act(async () => resolveFirst({ data: [entry('old')], nextCursor: null }));
  expect(result.current.entries[0].id).toBe('new');
  api.mockImplementationOnce(() => new Promise(() => {}));
  act(() => {
    void result.current.reload();
  });
  const pending = api.mock.calls.at(-1)![2]!;
  unmount();
  expect(pending.aborted).toBe(true);
});
