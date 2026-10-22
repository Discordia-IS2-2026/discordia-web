import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { serversApi } from '@discordia/core';
import { ChannelTopicModal } from './ChannelTopicModal';
import { CreateCategoryModal } from './CreateCategoryModal';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateInviteModal } from './CreateInviteModal';
import { CreateServerModal } from './CreateServerModal';
import { JoinServerModal } from './JoinServerModal';
import { EditChannelModal } from './EditChannelModal';
import { ServerSettingsModal } from './ServerSettingsModal';
import { DeleteChannelModal } from './DeleteChannelModal';
import { useLightDismiss } from '../hooks/useLightDismiss';
import { TestPointerEvent } from '../test/pointerEvents';
import { deferred } from '../test/roleFixtures';

const channel = {
  id: 'channel-a',
  serverId: 'server-a',
  name: 'general',
  type: 'TEXT' as const,
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
};
const server = { id: 'server-a', ownerId: 'owner', name: 'Servidor', iconUrl: null };
const point = { pointerId: 1, button: 0, clientX: -10, clientY: -10 };
const backdropClick = (root: Element) => {
  fireEvent.pointerDown(root, point);
  fireEvent.pointerUp(root, point);
  fireEvent.click(root, point);
};
beforeEach(() => {
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: server.id,
    permissions: [],
    canManage: false,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['topic', 'category', 'channel', 'invite', 'server', 'join', 'settings', 'edit'])(
  'enables light dismiss only after a complete backdrop click in ordinary %s modal',
  async (kind) => {
    const close = vi.fn();
    const modals = {
      topic: <ChannelTopicModal channel={channel} onClose={close} />,
      category: <CreateCategoryModal onClose={close} onCreate={vi.fn()} onCreated={vi.fn()} />,
      channel: (
        <CreateChannelModal
          type="TEXT"
          categoryId={null}
          onClose={close}
          onCreate={vi.fn()}
          onCreated={vi.fn()}
        />
      ),
      invite: <CreateInviteModal serverName="Servidor" onClose={close} onCreate={vi.fn()} />,
      server: <CreateServerModal onClose={close} onCreate={vi.fn()} onCreated={vi.fn()} />,
      join: <JoinServerModal onClose={close} onContinue={vi.fn()} />,
      settings: (
        <ServerSettingsModal
          server={server}
          isOwner
          onClose={close}
          onOpenOwnershipTransfers={vi.fn()}
        />
      ),
      edit: (
        <EditChannelModal
          channel={channel}
          categories={[]}
          canEditPermissions={false}
          onClose={close}
          onSave={vi.fn()}
          onSaved={vi.fn()}
          onDelete={vi.fn()}
        />
      ),
    };
    render(modals[kind as keyof typeof modals]);
    const dialog = screen.getByRole('dialog');
    const root = dialog.closest('.modal-backdrop') ?? dialog;
    fireEvent.pointerDown(root, point);
    expect(close).not.toHaveBeenCalled();
    fireEvent.pointerCancel(root, point);
    fireEvent.click(root, point);
    expect(close).not.toHaveBeenCalled();
    backdropClick(root);
    expect(close).toHaveBeenCalledTimes(1);
    if (kind === 'settings')
      await waitFor(() => expect(serversApi.getDefaultPermissions).toHaveBeenCalled());
  },
);

it('ignores content, dialog padding, portal menus and drags released outside', () => {
  const close = vi.fn();
  function Harness() {
    const dismiss = useLightDismiss<HTMLDialogElement>(close);
    return (
      <dialog open {...dismiss}>
        <button>Contenido</button>
        {createPortal(<button role="menuitem">Opción del popover</button>, document.body)}
      </dialog>
    );
  }
  render(<Harness />);
  const dialog = screen.getByRole('dialog');
  vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
    x: 10,
    y: 10,
    left: 10,
    top: 10,
    right: 210,
    bottom: 210,
    width: 200,
    height: 200,
    toJSON: () => ({}),
  });
  backdropClick(screen.getByRole('button', { name: 'Contenido' }));
  backdropClick(screen.getByRole('menuitem'));
  const padding = { ...point, clientX: 15, clientY: 15 };
  fireEvent.pointerDown(dialog, padding);
  fireEvent.pointerUp(dialog, padding);
  fireEvent.click(dialog, padding);
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Contenido' }), padding);
  fireEvent.pointerUp(dialog, point);
  fireEvent.click(dialog, point);
  fireEvent.pointerDown(dialog, point);
  fireEvent.pointerUp(dialog, { ...point, clientX: -50 });
  fireEvent.click(dialog, point);
  expect(close).not.toHaveBeenCalled();
  backdropClick(dialog);
  expect(close).toHaveBeenCalledTimes(1);
});

it('requires explicit confirmation for a dirty creation form, for Cancel/Escape/backdrop alike', () => {
  const close = vi.fn();
  render(<CreateCategoryModal onClose={close} onCreate={vi.fn()} onCreated={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Comunidad' } });
  vi.mocked(window.confirm).mockReturnValue(false);
  backdropClick(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(close).not.toHaveBeenCalled();
  expect(window.confirm).toHaveBeenCalledTimes(3);
  vi.mocked(window.confirm).mockReturnValue(true);
  backdropClick(screen.getByRole('dialog'));
  expect(close).toHaveBeenCalledTimes(1);
});

it('does not close a creation form while saving', async () => {
  const close = vi.fn();
  const pending = deferred<never>();
  render(
    <CreateCategoryModal onClose={close} onCreate={() => pending.promise} onCreated={vi.fn()} />,
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Comunidad' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear categoría' }));
  backdropClick(screen.getByRole('dialog'));
  expect(close).not.toHaveBeenCalled();
  expect(window.confirm).not.toHaveBeenCalled();
});

it('does not enable backdrop dismissal on destructive confirmations', () => {
  const close = vi.fn();
  render(
    <DeleteChannelModal channel={channel} onClose={close} onDelete={vi.fn()} onDeleted={vi.fn()} />,
  );
  backdropClick(screen.getByRole('dialog'));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(close).toHaveBeenCalledTimes(1);
});

it('restores focus after backdrop dismissal using the existing dialog lifecycle', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Abrir tema</button>
        {open && <ChannelTopicModal channel={channel} onClose={() => setOpen(false)} />}
      </>
    );
  }
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Abrir tema' });
  trigger.focus();
  fireEvent.click(trigger);
  backdropClick(screen.getByRole('dialog'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
