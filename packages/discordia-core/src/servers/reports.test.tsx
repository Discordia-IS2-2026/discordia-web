import { act, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import { MembershipEventsContext } from '../realtime/MembershipEventsContext';
import type { MembershipEventListeners } from '../realtime/MembershipEventsContext';
import type { ServerReport } from '../types/report';
import {
  getReportErrorMessage,
  isReportAlreadyPending,
  useReportNotifications,
  useServerReports,
} from './reports';

const SERVER = 's1';

const report = (id: string, overrides: Partial<ServerReport> = {}): ServerReport => ({
  id,
  serverId: SERVER,
  reporterId: 'reporter',
  targetType: 'USER',
  targetUserId: 'target',
  messageId: null,
  channelId: null,
  messageContent: null,
  reason: 'spam',
  status: 'PENDING',
  createdAt: '2026-10-31T12:00:00.000Z',
  resolvedBy: null,
  resolvedAt: null,
  ...overrides,
});

/** Contexto de eventos falso: deja emitir lo que mandaría el socket de notificaciones. */
function fakeEvents() {
  const listeners = new Set<MembershipEventListeners>();
  const wrapper = ({ children }: PropsWithChildren) => (
    <MembershipEventsContext.Provider
      value={{
        subscribe: (value) => {
          listeners.add(value);
          return () => listeners.delete(value);
        },
      }}
    >
      {children}
    </MembershipEventsContext.Provider>
  );
  const emit = (notify: (value: MembershipEventListeners) => void) =>
    act(() => listeners.forEach(notify));
  return { wrapper, emit };
}

const conflict = (code: string) => new ApiError('conflict', 409, { detail: 'x', code });

afterEach(() => vi.restoreAllMocks());

describe('getReportErrorMessage', () => {
  it('explains a pending duplicate (CA 2) for messages and users', () => {
    const error = conflict('REPORT_ALREADY_PENDING');
    expect(isReportAlreadyPending(error)).toBe(true);
    expect(getReportErrorMessage(error, 'MESSAGE')).toMatch(
      /^Ya tienes un reporte pendiente sobre este mensaje/,
    );
    expect(getReportErrorMessage(error, 'USER')).toMatch(
      /^Ya tienes un reporte pendiente sobre este usuario/,
    );
  });

  it('maps the other statuses and falls back to a generic message', () => {
    expect(isReportAlreadyPending(conflict('OTHER'))).toBe(false);
    expect(getReportErrorMessage(new ApiError('x', 400, null), 'MESSAGE')).toBe(
      'No puedes reportar tus propios mensajes.',
    );
    expect(getReportErrorMessage(new ApiError('x', 404, null), 'USER')).toBe(
      'El usuario ya no es miembro del servidor.',
    );
    expect(getReportErrorMessage(new Error('red'), 'USER')).toBe(
      'No se pudo enviar el reporte. Inténtalo de nuevo.',
    );
  });
});

describe('useServerReports', () => {
  it('reloads pending reports when report.created arrives for that server', async () => {
    const list = vi
      .spyOn(serversApi, 'listReports')
      .mockResolvedValueOnce({ data: [report('r1')], nextCursor: null })
      .mockResolvedValueOnce({ data: [report('r2'), report('r1')], nextCursor: null });
    const { wrapper, emit } = fakeEvents();
    const { result } = renderHook(() => useServerReports(SERVER), { wrapper });
    await waitFor(() => expect(result.current.reports.map((item) => item.id)).toEqual(['r1']));

    const created = { reportId: 'x', targetType: 'USER' as const, createdAt: 'now' };
    emit((listeners) => listeners.onReportCreated?.({ ...created, serverId: 'other' }));
    expect(list).toHaveBeenCalledTimes(1);

    emit((listeners) => listeners.onReportCreated?.({ ...created, serverId: SERVER }));
    await waitFor(() =>
      expect(result.current.reports.map((item) => item.id)).toEqual(['r2', 'r1']),
    );
    expect(list).toHaveBeenLastCalledWith(SERVER, 'PENDING');
  });

  it('drops a report another moderator closed, live and on a 409', async () => {
    vi.spyOn(serversApi, 'listReports').mockResolvedValue({
      data: [report('r1'), report('r2'), report('r3')],
      nextCursor: null,
    });
    const resolveReport = vi
      .spyOn(serversApi, 'resolveReport')
      .mockResolvedValueOnce(report('r1', { status: 'RESOLVED' }))
      .mockRejectedValueOnce(conflict('REPORT_ALREADY_CLOSED'));
    const { wrapper, emit } = fakeEvents();
    const { result } = renderHook(() => useServerReports(SERVER), { wrapper });
    await waitFor(() => expect(result.current.reports).toHaveLength(3));

    await act(async () => {
      expect(await result.current.resolve('r1', 'RESOLVED')).toBe('resolved');
    });
    expect(resolveReport).toHaveBeenCalledWith(SERVER, 'r1', 'RESOLVED');
    await act(async () => {
      expect(await result.current.resolve('r2', 'DISMISSED')).toBe('already-closed');
    });
    expect(result.current.reports.map((item) => item.id)).toEqual(['r3']);

    emit((listeners) =>
      listeners.onReportResolved?.({
        serverId: SERVER,
        reportId: 'r3',
        status: 'DISMISSED',
        resolvedBy: 'mod',
        resolvedAt: 'now',
      }),
    );
    expect(result.current.reports).toEqual([]);
  });

  it('does not request anything while disabled', () => {
    const list = vi.spyOn(serversApi, 'listReports');
    const { wrapper } = fakeEvents();
    const { result } = renderHook(() => useServerReports(SERVER, 'PENDING', false), { wrapper });
    expect(list).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('shows a permission error to non-moderators', async () => {
    vi.spyOn(serversApi, 'listReports').mockRejectedValue(new ApiError('x', 403, null));
    const { wrapper } = fakeEvents();
    const { result } = renderHook(() => useServerReports(SERVER), { wrapper });
    await waitFor(() =>
      expect(result.current.error).toBe(
        'No tienes permiso para revisar los reportes de este servidor.',
      ),
    );
  });
});

describe('useReportNotifications', () => {
  it('keeps one notice per new report and drops it once someone closes it', () => {
    const { wrapper, emit } = fakeEvents();
    const { result } = renderHook(() => useReportNotifications(), { wrapper });
    const created = {
      serverId: SERVER,
      reportId: 'r1',
      targetType: 'MESSAGE' as const,
      createdAt: 'now',
    };

    emit((listeners) => listeners.onReportCreated?.(created));
    emit((listeners) => listeners.onReportCreated?.(created));
    expect(result.current.notifications).toEqual([created]);

    emit((listeners) =>
      listeners.onReportResolved?.({
        serverId: SERVER,
        reportId: 'r1',
        status: 'RESOLVED',
        resolvedBy: 'mod',
        resolvedAt: 'now',
      }),
    );
    expect(result.current.notifications).toEqual([]);
  });
});
