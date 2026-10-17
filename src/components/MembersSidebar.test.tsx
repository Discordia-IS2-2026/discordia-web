import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clearUserProfilesCache, usersApi } from '@discordia/core';
import type { ServerMembersPage, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { MembersSidebar } from './MembersSidebar';

const mocks = vi.hoisted(() => ({
  listMembers: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, serversApi: { listMembers: mocks.listMembers } };
});

const ownerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const secondMemberId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const server: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  ownerId,
};

const member = (membershipId: string, userId: string) => ({
  membershipId,
  userId,
  joinedAt: '2026-09-25T00:00:00.000Z',
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('MembersSidebar', () => {
  it('muestra el nombre de cada miembro cuando se resuelve su perfil', async () => {
    clearUserProfilesCache();
    const getByIds = vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: ownerId, name: 'Ana Perez', avatar_url: null },
      { id: memberId, name: 'Beto Gomez', avatar_url: null },
    ]);
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const ownerRow = (await screen.findByText('Ana Perez')).closest('li');
    expect(within(ownerRow as HTMLElement).getByText('Propietario')).toBeVisible();
    expect(screen.getByText('Beto Gomez')).toBeVisible();
    expect(screen.queryByText(memberId.slice(0, 8))).not.toBeInTheDocument();

    getByIds.mockRestore();
    clearUserProfilesCache();
  });

  it('shows loaded members, their full identifiers and the actual owner', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);

    const ownerRow = (await screen.findByText(ownerId.slice(0, 8))).closest('li');
    expect(ownerRow).toHaveAttribute('title', ownerId);
    expect(within(ownerRow as HTMLElement).getByText('Propietario')).toBeVisible();
    expect(screen.getByText(memberId.slice(0, 8))).toBeVisible();
    expect(screen.getByLabelText('2 miembros cargados')).toBeVisible();
  });

  it('offers transfer only when the current owner opens another member actions', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });
    const onTransferOwnership = vi.fn();
    const user = userEvent.setup();

    const view = render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onClose={vi.fn()}
        onTransferOwnership={onTransferOwnership}
        server={server}
      />,
    );
    const ownerRow = (await screen.findByText(ownerId.slice(0, 8))).closest('li')!;
    const memberRow = screen.getByText(memberId.slice(0, 8)).closest('li')!;

    fireEvent.contextMenu(ownerRow);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    memberRow.focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    await user.click(await screen.findByRole('menuitem', { name: 'Transferir propiedad' }));
    expect(onTransferOwnership).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));

    view.rerender(
      <MembersSidebar
        currentUserId={memberId}
        isOpen
        onClose={vi.fn()}
        onTransferOwnership={onTransferOwnership}
        server={server}
      />,
    );
    fireEvent.contextMenu(memberRow);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('ofrece vetar solo al owner y nunca sobre su propia fila', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });
    const onBanMember = vi.fn();
    const user = userEvent.setup();

    const view = render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onBanMember={onBanMember}
        onClose={vi.fn()}
        server={server}
      />,
    );
    const ownerRow = (await screen.findByText(ownerId.slice(0, 8))).closest('li')!;
    const memberRow = screen.getByText(memberId.slice(0, 8)).closest('li')!;

    fireEvent.contextMenu(ownerRow);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.contextMenu(memberRow, { clientX: 40, clientY: 40 });
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Transferir propiedad' })).toBeNull();
    const banItem = within(menu).getByRole('menuitem', { name: 'Vetar miembro' });
    await waitFor(() => expect(banItem).toHaveFocus());
    await user.click(banItem);
    expect(onBanMember).toHaveBeenCalledWith(expect.objectContaining({ userId: memberId }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    view.rerender(
      <MembersSidebar
        currentUserId={memberId}
        isOpen
        onBanMember={onBanMember}
        onClose={vi.fn()}
        server={server}
      />,
    );
    fireEvent.contextMenu(ownerRow);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('muestra transferir y vetar juntos cuando el owner tiene ambas acciones', async () => {
    mocks.listMembers.mockResolvedValue({
      data: [member('membership-owner', ownerId), member('membership-member', memberId)],
      nextCursor: null,
    });

    render(
      <MembersSidebar
        currentUserId={ownerId}
        isOpen
        onBanMember={vi.fn()}
        onClose={vi.fn()}
        onTransferOwnership={vi.fn()}
        server={server}
      />,
    );
    fireEvent.contextMenu((await screen.findByText(memberId.slice(0, 8))).closest('li')!);

    const items = within(await screen.findByRole('menu')).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Transferir propiedad',
      'Vetar miembro',
    ]);
  });

  it('discards a late response when the selected server changes', async () => {
    let resolveOldPage: ((page: ServerMembersPage) => void) | undefined;
    const oldPage = new Promise<ServerMembersPage>((resolve) => {
      resolveOldPage = resolve;
    });
    const newServer = { ...server, id: '22222222-2222-4222-8222-222222222222' };

    mocks.listMembers.mockReturnValueOnce(oldPage).mockResolvedValueOnce({
      data: [member('membership-new', secondMemberId)],
      nextCursor: null,
    });

    const view = render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);
    view.rerender(
      <MembersSidebar key={newServer.id} isOpen onClose={vi.fn()} server={newServer} />,
    );

    expect(await screen.findByText(secondMemberId.slice(0, 8))).toBeVisible();
    resolveOldPage?.({ data: [member('membership-old', memberId)], nextCursor: null });
    await waitFor(() => expect(screen.queryByText(memberId.slice(0, 8))).not.toBeInTheDocument());
  });

  it('appends a second page without duplicating memberships', async () => {
    mocks.listMembers
      .mockResolvedValueOnce({
        data: [member('membership-member', memberId)],
        nextCursor: 'opaque-cursor',
      })
      .mockResolvedValueOnce({
        data: [member('membership-member', memberId), member('membership-second', secondMemberId)],
        nextCursor: null,
      });
    const user = userEvent.setup();

    render(<MembersSidebar isOpen onClose={vi.fn()} server={server} />);
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }));

    expect(await screen.findByText(secondMemberId.slice(0, 8))).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(mocks.listMembers).toHaveBeenNthCalledWith(
      2,
      server.id,
      'opaque-cursor',
      expect.any(AbortSignal),
    );
  });

  it('shows an error without replacing the main content', async () => {
    mocks.listMembers.mockRejectedValue(new Error('network failure'));

    render(
      <>
        <main>Contenido del canal</main>
        <MembersSidebar isOpen onClose={vi.fn()} server={server} />
      </>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los miembros.',
    );
    expect(screen.getByRole('main')).toHaveTextContent('Contenido del canal');
  });
});
