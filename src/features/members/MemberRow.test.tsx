import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { clearUserProfilesCache, useUserProfiles, usersApi } from '@discordia/core';
import type { PublicUser } from '@discordia/core';
import { MemberRow } from './MemberRow';

const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
const rowProps = {
  status: 'offline' as const,
  isOwner: false,
  hasMenu: false,
  isMenuOpen: false,
  onOpenMenu: vi.fn(),
};
function Members() {
  const profiles = useUserProfiles(ids);
  return (
    <ul>
      {ids.map((id) => (
        <MemberRow
          key={id}
          {...rowProps}
          member={{ membershipId: id, userId: id, joinedAt: '' }}
          profile={profiles[id]}
        />
      ))}
    </ul>
  );
}
afterEach(() => {
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

it('resolves names in one cached batch and never exposes user IDs in hover labels or fallbacks', async () => {
  clearUserProfilesCache();
  let resolve!: (profiles: PublicUser[]) => void;
  const request = vi.spyOn(usersApi, 'getByIds').mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  render(<Members />);
  const rows = screen.getAllByTitle('Usuario desconocido');
  expect(rows).toHaveLength(2);
  for (const row of rows) fireEvent.mouseOver(row);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith(ids);
  for (const id of ids) expect(document.body.textContent).not.toContain(id);
  await act(async () =>
    resolve(ids.map((id, i) => ({ id, name: i ? 'Beto' : 'Ana', avatar_url: null }))),
  );
  for (const name of ['Ana', 'Beto']) {
    fireEvent.mouseOver(screen.getByTitle(name));
    expect(screen.getByTitle(name)).toHaveTextContent(name);
  }
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByTitle(ids[0])).not.toBeInTheDocument();
});

it('keeps a readable fallback when profile resolution fails', async () => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockRejectedValue(new Error('offline'));
  render(<Members />);
  await waitFor(() => expect(usersApi.getByIds).toHaveBeenCalledTimes(1));
  expect(screen.getAllByTitle('Usuario desconocido')).toHaveLength(2);
  for (const id of ids) expect(document.body.textContent).not.toContain(id.slice(0, 8));
});
