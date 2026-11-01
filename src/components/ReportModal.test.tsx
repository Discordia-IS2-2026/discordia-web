import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, clearUserProfilesCache, usersApi } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { ReportModal } from './ReportModal';

const mocks = vi.hoisted(() => ({ createReport: vi.fn() }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, serversApi: { createReport: mocks.createReport } };
});

const serverId = '11111111-1111-4111-8111-111111111111';
const authorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const messageTarget = {
  targetType: 'MESSAGE' as const,
  messageId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  authorId,
  content: 'mensaje ofensivo',
};

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: authorId, name: 'Beto', avatar_url: null },
  ]);
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('ReportModal', () => {
  it('CA 1: envía el reporte del mensaje con el motivo y confirma', async () => {
    const user = userEvent.setup();
    mocks.createReport.mockResolvedValue({ id: 'r1' });
    render(
      <ReportModal
        onClose={vi.fn()}
        serverId={serverId}
        serverName="Discordia"
        target={messageTarget}
      />,
    );

    expect(screen.getByText('mensaje ofensivo')).toBeVisible();
    expect(await screen.findByText('Beto')).toBeVisible();
    const send = screen.getByRole('button', { name: 'Enviar reporte' });
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText('Motivo'), '  insultos  ');
    await user.click(send);

    expect(mocks.createReport).toHaveBeenCalledWith(serverId, {
      targetType: 'MESSAGE',
      messageId: messageTarget.messageId,
      reason: 'insultos',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Enviamos tu reporte a los moderadores de Discordia',
    );
  });

  it('CA 2: avisa que ya tiene un reporte pendiente sobre ese usuario', async () => {
    const user = userEvent.setup();
    mocks.createReport.mockRejectedValue(
      new ApiError('conflict', 409, { detail: 'x', code: 'REPORT_ALREADY_PENDING' }),
    );
    render(
      <ReportModal
        onClose={vi.fn()}
        serverId={serverId}
        serverName="Discordia"
        target={{ targetType: 'USER', userId: authorId }}
      />,
    );

    await user.type(screen.getByLabelText('Motivo'), 'spam');
    await user.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    expect(mocks.createReport).toHaveBeenCalledWith(serverId, {
      targetType: 'USER',
      userId: authorId,
      reason: 'spam',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya tienes un reporte pendiente sobre este usuario.',
    );
    // Sigue abierto para que lo cierre: no se confirma un envío que no hubo.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
