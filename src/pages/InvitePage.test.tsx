import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { InvitePage } from './InvitePage';

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  join: vi.fn(),
  reloadServers: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, invitesApi: { preview: mocks.preview, join: mocks.join } };
});

vi.mock('../hooks/useAppShell', () => ({
  useAppShell: () => ({ reloadServers: mocks.reloadServers }),
}));

const code = 'a'.repeat(32);

afterEach(() => {
  vi.clearAllMocks();
});

describe('InvitePage', () => {
  it('avisa en español que el usuario está vetado y no lo deja entrar', async () => {
    const user = userEvent.setup();
    mocks.preview.mockResolvedValue({
      serverId: '11111111-1111-4111-8111-111111111111',
      serverName: 'Discordia',
      serverIconUrl: null,
    });
    mocks.join.mockRejectedValue(
      new ApiError('user is banned from this server', 403, {
        detail: 'user is banned from this server',
      }),
    );

    render(
      <MemoryRouter initialEntries={[`/invite/${code}`]}>
        <Routes>
          <Route path="invite/:code" element={<InvitePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: 'Unirse al servidor' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No puedes unirte');
    expect(alert).toHaveTextContent('No puedes unirte a este servidor porque estás vetado.');
    expect(alert).not.toHaveTextContent(/banned/i);
    expect(mocks.reloadServers).not.toHaveBeenCalled();
  });
});
