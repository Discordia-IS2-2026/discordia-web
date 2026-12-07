import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  configureDiscordia,
  createMemoryStorage,
  FriendsContext,
  removeStoredSession,
  storeSession,
} from '@discordia/core';
import type { FriendsContextValue } from '@discordia/core';
import { DirectBlockControl } from './DirectBlockControl';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
let blocked: Map<string, boolean>;
let failLookup: boolean;
let failChange: boolean;
let delayedLookup: Promise<Response> | null;
let delayedChange: Promise<Response> | null;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  configureDiscordia({
    apiUrl: 'http://localhost:3000',
    messagingUrl: 'http://localhost:4030',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: {
      id: A,
      name: 'Ana',
      email: 'ana@test.local',
      role: 'user',
      created_at: '2026-10-08T15:00:00.000Z',
    },
    access_token: 'access-a',
    refresh_token: 'refresh-a',
    expires_in: 3600,
  });
  blocked = new Map([
    [B, false],
    [C, true],
  ]);
  failLookup = false;
  failChange = false;
  delayedLookup = null;
  delayedChange = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const userId = new URL(String(input)).pathname.split('/').at(-1)!;
      if ((init.method ?? 'GET') === 'GET') {
        if (delayedLookup) {
          const response = delayedLookup;
          delayedLookup = null;
          return response;
        }
        if (failLookup) return json({ error: { message: 'internal error' } }, 500);
        const ownBlock = blocked.get(userId) ?? false;
        return json({ blocked: ownBlock, canSend: !ownBlock });
      }
      if (delayedChange) {
        const response = delayedChange;
        delayedChange = null;
        return response;
      }
      if (failChange) return json({ error: { message: 'internal error' } }, 500);
      blocked.set(userId, init.method === 'PUT');
      return new Response(null, { status: 204 });
    }),
  );
});

afterEach(() => {
  cleanup();
  removeStoredSession();
  vi.unstubAllGlobals();
});

describe('Web recipient blocks', () => {
  it('queries, blocks and unblocks using the authenticated endpoints without a body', async () => {
    const user = userEvent.setup();
    render(<DirectBlockControl actorId={A} userId={B} userName="Bruno" />);
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    const dialog = screen.getByRole('dialog', { name: 'Bloquear usuario' });
    expect(dialog).toHaveTextContent('¿Querés bloquear a Bruno?');
    expect(fetch).toHaveBeenCalledTimes(1);
    await user.click(within(dialog).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Bloqueaste a Bruno. No pueden intercambiar mensajes directos.',
    );
    await user.click(screen.getByRole('button', { name: 'Desbloquear usuario' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Podrán intercambiar mensajes si no hay otro bloqueo activo.',
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desbloquear' }),
    );
    expect(await screen.findByRole('button', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(
      vi.mocked(fetch).mock.calls.map(([url, init]) => ({
        url: String(url),
        method: init?.method,
        body: init?.body,
        authorization: new Headers(init?.headers).get('Authorization'),
      })),
    ).toEqual(
      ['GET', 'PUT', 'DELETE', 'GET'].map((method) => ({
        url: `http://localhost:3000/direct-messages/blocks/${B}`,
        method,
        body: undefined,
        authorization: 'Bearer access-a',
      })),
    );
  });

  it('blocking a friend also removes the friendship (users does not see blocks)', async () => {
    const user = userEvent.setup();
    const remove = vi.fn(async () => undefined);
    const friends = {
      relationshipOf: (id: string) => (id === B ? 'friends' : 'none'),
      remove,
    } as unknown as FriendsContextValue;
    render(
      <FriendsContext.Provider value={friends}>
        <DirectBlockControl actorId={A} userId={B} userName="Bruno" />
      </FriendsContext.Provider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    const dialog = screen.getByRole('dialog', { name: 'Bloquear usuario' });
    expect(dialog).toHaveTextContent('si son amigos, dejarán de serlo');
    await user.click(within(dialog).getByRole('button', { name: 'Bloquear' }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith(B));
    // Desbloquear no vuelve a tocar la amistad.
    await user.click(await screen.findByRole('button', { name: 'Desbloquear usuario' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desbloquear' }),
    );
    expect(await screen.findByRole('button', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('loads an existing block instead of assuming the user is unblocked', async () => {
    render(<DirectBlockControl actorId={A} userId={C} />);
    expect(await screen.findByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
  });

  it('allows a failed lookup to be retried without writing an unknown block state', async () => {
    failLookup = true;
    const user = userEvent.setup();
    render(<DirectBlockControl actorId={A} userId={B} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo consultar el bloqueo.');
    expect(screen.queryByRole('button', { name: 'Bloquear usuario' })).not.toBeInTheDocument();
    failLookup = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar consulta' }));
    expect(await screen.findByRole('button', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  });

  it('preserves the confirmed state when a mutation fails and supports retry', async () => {
    failChange = true;
    const user = userEvent.setup();
    render(<DirectBlockControl actorId={A} userId={B} />);
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo bloquear al usuario.');
    expect(screen.getByRole('button', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Desbloquear usuario' })).not.toBeInTheDocument();
    failChange = false;
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([false, true])(
    'keeps the member action visible while loading its block state (%s)',
    async (isBlocked) => {
      let finish!: (response: Response) => void;
      delayedLookup = new Promise((resolve) => {
        finish = resolve;
      });
      render(<DirectBlockControl actorId={A} userId={B} inMenu />);
      const action = screen.getByRole('menuitem', { name: 'Cargando bloqueo…' });
      expect(action).toBeVisible();
      expect(action).toBeDisabled();
      expect(action).toHaveAttribute('aria-busy', 'true');
      fireEvent.click(action);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);

      await act(async () => {
        finish(json({ blocked: isBlocked, canSend: !isBlocked }));
      });
      expect(
        screen.getByRole('menuitem', {
          name: isBlocked ? 'Desbloquear usuario' : 'Bloquear usuario',
        }),
      ).toBe(action);
      expect(action).toBeEnabled();
      expect(action).toHaveAttribute('aria-busy', 'false');
      expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
    },
  );

  it('keeps failed lookups visible in member menus and retries without reopening', async () => {
    failLookup = true;
    const user = userEvent.setup();
    render(<DirectBlockControl actorId={A} userId={B} inMenu />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo consultar el bloqueo.');
    const action = screen.getByRole('menuitem', { name: 'Reintentar consulta' });
    expect(action).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);

    failLookup = false;
    await user.click(action);
    expect(await screen.findByRole('menuitem', { name: 'Bloquear usuario' })).toBe(action);
    expect(action).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  });

  it('discards a late lookup response after switching recipients', async () => {
    let finish!: (response: Response) => void;
    delayedLookup = new Promise((resolve) => {
      finish = resolve;
    });
    const view = render(<DirectBlockControl actorId={A} userId={B} />);
    const signal = vi.mocked(fetch).mock.calls[0]![1]!.signal;
    view.rerender(<DirectBlockControl actorId={A} userId={C} />);
    expect(await screen.findByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
    await act(async () => {
      finish(json({ blocked: false, canSend: true }));
    });
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
  });

  it('does not apply an old mutation result to a different recipient', async () => {
    let finish!: (response: Response) => void;
    delayedChange = new Promise((resolve) => {
      finish = resolve;
    });
    const user = userEvent.setup();
    const view = render(<DirectBlockControl actorId={A} userId={B} />);
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }));
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardando…' }),
    ).toBeDisabled();
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }),
    ).toBeDisabled();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('dialog')).toBeVisible();
    blocked.set(C, false);
    view.rerender(<DirectBlockControl actorId={A} userId={C} />);
    await screen.findByRole('button', { name: 'Bloquear usuario' });
    await act(async () => {
      finish(new Response(null, { status: 204 }));
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Bloquear usuario' })).toBeEnabled(),
    );
    expect(screen.queryByRole('button', { name: 'Desbloquear usuario' })).not.toBeInTheDocument();
  });

  it.each([false, true])(
    'canceling or dismissing confirmation never changes the block (%s)',
    async (isBlocked) => {
      blocked.set(B, isBlocked);
      const user = userEvent.setup();
      render(<DirectBlockControl actorId={A} userId={B} userName="Bruno" />);
      const trigger = await screen.findByRole('button', {
        name: isBlocked ? 'Desbloquear usuario' : 'Bloquear usuario',
      });
      await user.click(trigger);
      const cancel = within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' });
      expect(cancel).toHaveFocus();
      await user.click(cancel);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
      await user.click(trigger);
      fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(blocked.get(B)).toBe(isBlocked);
    },
  );

  it('discards an open confirmation when switching recipients', async () => {
    const user = userEvent.setup();
    const view = render(<DirectBlockControl actorId={A} userId={B} userName="Bruno" />);
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    view.rerender(<DirectBlockControl actorId={A} userId={C} userName="Carla" />);
    await screen.findByRole('button', { name: 'Desbloquear usuario' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    view.rerender(<DirectBlockControl actorId={A} userId={B} userName="Bruno" />);
    await screen.findByRole('button', { name: 'Bloquear usuario' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  });

  it.each([A, A.toUpperCase(), undefined])(
    'does not offer blocking oneself or without a user (%s)',
    (actorId) => {
      render(<DirectBlockControl actorId={actorId} userId={A} />);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();
    },
  );
});
