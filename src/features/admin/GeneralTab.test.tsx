import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { serversApi } from '@discordia/core';

import { GeneralTab } from './GeneralTab';

it('los permisos para todos los miembros no ofrecen los que solo se conceden con un rol', async () => {
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server-1',
    permissions: [],
    canManage: true,
  });
  render(
    <GeneralTab
      isOwner
      onBusyChange={vi.fn()}
      onDelete={vi.fn()}
      onLeave={vi.fn()}
      onServerSaved={vi.fn()}
      server={{ id: 'server-1', name: 'Comunidad', ownerId: 'owner', iconUrl: null }}
    />,
  );

  expect(
    await screen.findByRole('checkbox', { name: 'Permitir que los miembros mencionen roles' }),
  ).toBeEnabled();
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  for (const title of ['Gestionar mensajes', 'Gestionar emojis'])
    expect(screen.queryByText(title)).not.toBeInTheDocument();
});
