import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, OwnershipTransfersContext } from '@discordia/core';
import type {
  OwnershipTransferUpdatedEvent,
  OwnershipTransfersContextValue,
  ServerMember,
  ServerSummary,
  UserOwnershipTransfer,
} from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { OwnershipTransfersModal } from './OwnershipTransfersModal';
import { TransferOwnershipDialog } from '../features/admin/MemberModerationDialogs';
import { createMockModerationService } from '../services/mock/moderation';
import { ServicesProvider } from '../services/ServicesProvider';

const mocks = vi.hoisted(() => ({
  listMine: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, ownershipTransfersApi: mocks };
});

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const recipientId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId,
};
const recipient: ServerMember = {
  membershipId: '22222222-2222-4222-8222-222222222222',
  userId: recipientId,
  joinedAt: '2026-09-25T00:00:00.000Z',
};

const transfer: UserOwnershipTransfer = {
  id: '33333333-3333-4333-8333-333333333333',
  serverId: server.id,
  serverName: server.name,
  serverIconUrl: null,
  fromOwnerId: ownerId,
  toUserId: recipientId,
  status: 'PENDING',
  createdAt: '2026-09-25T00:00:00.000Z',
  resolvedAt: null,
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  mocks.listMine.mockResolvedValue({ data: [transfer] });
  mocks.accept.mockResolvedValue({ ...transfer, status: 'ACCEPTED' });
  mocks.reject.mockResolvedValue({ ...transfer, status: 'REJECTED' });
  mocks.cancel.mockResolvedValue({ ...transfer, status: 'CANCELLED' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ownership transfer modals', () => {
  it('allows recipients to accept or reject and the current owner to cancel', async () => {
    const scenarios = [
      {
        currentUserId: recipientId,
        openButton: 'Aceptar',
        confirmButton: 'Aceptar transferencia',
        api: mocks.accept,
      },
      {
        currentUserId: recipientId,
        openButton: 'Rechazar',
        confirmButton: 'Rechazar',
        api: mocks.reject,
      },
      {
        currentUserId: ownerId,
        openButton: 'Cancelar solicitud',
        confirmButton: 'Cancelar solicitud',
        api: mocks.cancel,
      },
    ];

    for (const scenario of scenarios) {
      const onOwnershipChanged = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      const view = render(
        <OwnershipTransfersModal
          currentUserId={scenario.currentUserId}
          onClose={vi.fn()}
          onOwnershipChanged={onOwnershipChanged}
          servers={[server]}
        />,
      );
      const dialog = await screen.findByRole('dialog', { name: 'Transferencias pendientes' });

      await user.click(within(dialog).getByRole('button', { name: scenario.openButton }));
      await user.click(within(dialog).getByRole('button', { name: scenario.confirmButton }));

      await waitFor(() => expect(scenario.api).toHaveBeenCalledWith(server.id, transfer.id));
      expect(onOwnershipChanged).toHaveBeenCalledOnce();
      view.unmount();
      vi.clearAllMocks();
      mocks.listMine.mockResolvedValue({ data: [transfer] });
      mocks.accept.mockResolvedValue({ ...transfer, status: 'ACCEPTED' });
      mocks.reject.mockResolvedValue({ ...transfer, status: 'REJECTED' });
      mocks.cancel.mockResolvedValue({ ...transfer, status: 'CANCELLED' });
    }
  });

  it('explains in Spanish that a transfer cancelled before acceptance is no longer pending', async () => {
    const user = userEvent.setup();
    const onOwnershipChanged = vi.fn();
    mocks.accept.mockRejectedValue(
      new ApiError('ownership transfer is no longer pending', 409, null),
    );

    render(
      <OwnershipTransfersModal
        currentUserId={recipientId}
        onClose={vi.fn()}
        onOwnershipChanged={onOwnershipChanged}
        servers={[server]}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Transferencias pendientes' });
    await user.click(within(dialog).getByRole('button', { name: 'Aceptar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aceptar transferencia' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(
      'La solicitud ya no está pendiente: fue cancelada, rechazada o aceptada.',
    );
    expect(alert).not.toHaveTextContent('ownership transfer is no longer pending');
    expect(onOwnershipChanged).not.toHaveBeenCalled();
  });

  it('keeps request errors in the dialog and never reports success', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    const services = {
      moderation: createMockModerationService(
        {},
        {
          failNext: {
            requestOwnershipTransfer: new ApiError(
              'another ownership transfer is already pending',
              409,
              null,
            ),
          },
        },
      ),
    };

    render(
      <ServicesProvider services={services}>
        <TransferOwnershipDialog
          member={recipient}
          onClose={vi.fn()}
          onDone={onDone}
          server={server}
        />
      </ServicesProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: /Transferir ownership a/ });
    await user.click(within(dialog).getByRole('button', { name: 'Enviar solicitud' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Ya hay otra transferencia de propiedad pendiente en este servidor.',
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(dialog).toBeVisible();
  });
});

describe('ownership transfer notices in the modal', () => {
  const renderWithNotices = (props: { serverId?: string } = {}) => {
    const listeners = new Set<(event: OwnershipTransferUpdatedEvent) => void>();
    const value: OwnershipTransfersContextValue = {
      transfers: [],
      loading: false,
      loadError: false,
      pendingCount: 1,
      unreadCount: 1,
      reload: vi.fn(),
      markRead: vi.fn(async () => undefined),
      onUpdated: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const view = render(
      <OwnershipTransfersContext.Provider value={value}>
        <OwnershipTransfersModal
          currentUserId={recipientId}
          onClose={vi.fn()}
          onOwnershipChanged={vi.fn()}
          servers={[server]}
          {...props}
        />
      </OwnershipTransfersContext.Provider>,
    );
    const emit = (event: OwnershipTransferUpdatedEvent) =>
      act(() => listeners.forEach((listener) => listener(event)));
    return { ...view, value, listeners, emit };
  };

  it('marks the notices as read when it opens', async () => {
    const { value } = renderWithNotices();
    await screen.findByRole('dialog', { name: 'Transferencias pendientes' });
    expect(value.markRead).toHaveBeenCalledTimes(1);
  });

  it('refreshes while open when a transfer changes (e.g. cancelled by a kick)', async () => {
    const { emit, listeners, unmount } = renderWithNotices({ serverId: server.id });
    const dialog = await screen.findByRole('dialog', { name: 'Transferencias del servidor' });
    await within(dialog).findByRole('button', { name: 'Aceptar' });
    mocks.listMine.mockResolvedValue({ data: [{ ...transfer, status: 'CANCELLED' }] });

    emit({
      transferId: transfer.id,
      serverId: server.id,
      status: 'CANCELLED',
      reason: 'RECIPIENT_KICKED',
      unreadCount: 0,
    });

    await waitFor(() =>
      expect(within(dialog).queryByRole('button', { name: 'Aceptar' })).toBeNull(),
    );
    unmount();
    expect(listeners.size).toBe(0);
  });

  it('reloads the crown after resolving a request', async () => {
    const user = userEvent.setup();
    const { value } = renderWithNotices();
    const dialog = await screen.findByRole('dialog', { name: 'Transferencias pendientes' });
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));

    await waitFor(() => expect(mocks.reject).toHaveBeenCalled());
    await waitFor(() => expect(value.reload).toHaveBeenCalled());
  });
});
