import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  AuthContext,
  messagesApi,
  myTimeoutBlockedAttemptNotice,
  myTimeoutComposerNotice,
} from '@discordia/core';
import type * as Core from '@discordia/core';
import type { Message } from '@discordia/core';

import { ToastProvider } from '../../state/ToastProvider';
import { ChannelView } from './ChannelView';

const timeout = vi.hoisted(() => ({
  state: { timedOutUntil: null as string | null, isTimedOut: false },
  report: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof Core>();
  return {
    ...actual,
    useChannelRealtime: (...args: Parameters<typeof actual.useChannelConversation>) => ({
      ...actual.useChannelConversation(...args),
      isConnected: true,
      connectionError: null,
      typingUserIds: [],
      notifyTyping: () => {},
    }),
    useMyMemberTimeout: () => ({
      ...timeout.state,
      isLoading: false,
      error: null,
      reload: vi.fn(),
    }),
    reportMemberTimedOut: timeout.report,
    useServerMembers: () => ({ members: [] }),
    useServerRoles: () => ({ roles: [] }),
    useServerPermissions: () => ({ permissions: null }),
    useUserProfiles: () => ({}),
    useUnread: () => ({ setActiveChannel: vi.fn(), markChannelRead: vi.fn() }),
  };
});

const UNTIL = new Date(Date.now() + 10 * 60_000).toISOString();
const own: Message = {
  messageId: 'message-1',
  channelId: 'channel-1',
  authorId: 'user-1',
  content: 'Mi mensaje',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-10-23T12:00:00Z',
  reactionsCount: 0,
};
const channel = (permissions: string[]) => ({
  id: 'channel-1',
  serverId: 'server-1',
  name: 'general',
  type: 'TEXT' as const,
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
  effectivePermissions: permissions,
});
const auth = {
  user: { id: 'user-1', name: 'Usuario', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const view = (permissions: string[]) => (
  <AuthContext.Provider value={auth}>
    <ToastProvider>
      <ChannelView channel={channel(permissions)} channelId="channel-1" serverId="server-1" />
    </ToastProvider>
  </AuthContext.Provider>
);
const editor = () => screen.getByRole('textbox', { name: 'Mensaje para #general' });

beforeEach(() => {
  timeout.state = { timedOutUntil: null, isTimedOut: false };
  timeout.report.mockReset();
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items: [own],
    nextCursor: null,
    prevCursor: null,
  });
});
afterEach(() => vi.restoreAllMocks());

describe('usuario aislado en un canal de texto', () => {
  it('deshabilita el input con el cartel de aislamiento (distinto del de solo lectura)', async () => {
    timeout.state = { timedOutUntil: UNTIL, isTimedOut: true };
    // Servers ya saca SEND_MESSAGES mientras dura el aislamiento.
    render(view(['VIEW_CHANNEL']));
    await screen.findByText('Mi mensaje');
    expect(editor()).toHaveAttribute('aria-disabled', 'true');
    // Con la hora, en el amarillo de aviso (el mismo token que el cartel de la barra de voz).
    const notice = myTimeoutComposerNotice(UNTIL);
    expect(notice).toMatch(/^Estás aislado hasta (las|el) .+\. No podés enviar mensajes\.$/);
    expect(editor()).toHaveAttribute('data-placeholder', notice);
    expect(editor()).toHaveClass('empty:before:text-warning-300');
    expect(editor()).not.toHaveClass('empty:before:text-fg-faint');
    expect(document.querySelector('[data-composer-locked]')).toHaveClass('text-warning-300');
    // Accesible: el campo se describe con el texto del aislamiento.
    expect(editor()).toHaveAccessibleDescription(notice);
    expect(screen.queryByText('No tenés permiso para enviar mensajes en este canal')).toBeNull();
  });

  it('al tocar la barra, apretar Enter o tocar Regalo/Emoji avisa por qué, sin apilar avisos', async () => {
    timeout.state = { timedOutUntil: UNTIL, isTimedOut: true };
    render(view(['VIEW_CHANNEL']));
    await screen.findByText('Mi mensaje');
    const attempt = myTimeoutBlockedAttemptNotice(UNTIL);
    expect(attempt).toMatch(/^No podés enviar mensajes: estás aislado hasta (las|el) .+\.$/);
    expect(screen.queryByText(attempt)).toBeNull();

    fireEvent.click(editor());
    expect(screen.getByText(attempt)).toBeInTheDocument();
    // Varios intentos seguidos: un solo aviso (mismo key, se reemplaza).
    fireEvent.click(editor());
    fireEvent.keyDown(editor(), { key: 'Enter' });
    const gift = screen.getByRole('button', { name: 'Regalo' });
    const emoji = screen.getByRole('button', { name: 'Insertar emoji' });
    for (const button of [gift, emoji]) {
      expect(button).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(button);
    }
    fireEvent.click(document.querySelector('[data-composer]')!);
    expect(screen.getAllByText(attempt)).toHaveLength(1);
    // Emoji no abre el selector.
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sin poder reaccionar ni editar; borrar su mensaje sigue disponible', async () => {
    timeout.state = { timedOutUntil: UNTIL, isTimedOut: true };
    render(view(['VIEW_CHANNEL']));
    await screen.findByText('Mi mensaje');
    expect(screen.queryByRole('button', { name: 'Agregar reacción' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Reacciones rápidas' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    expect(await screen.findByRole('menuitem', { name: 'Eliminar' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Editar' })).toBeNull();
  });

  it('el cartel desaparece al vencer o levantarse, sin recargar la página', async () => {
    timeout.state = { timedOutUntil: UNTIL, isTimedOut: true };
    const { rerender } = render(view(['VIEW_CHANNEL']));
    await screen.findByText(myTimeoutComposerNotice(UNTIL));

    timeout.state = { timedOutUntil: null, isTimedOut: false };
    rerender(view(['VIEW_CHANNEL', 'SEND_MESSAGES']));
    await waitFor(() => expect(screen.queryByText(myTimeoutComposerNotice(UNTIL))).toBeNull());
    expect(editor()).not.toHaveAttribute('aria-disabled', 'true');
    expect(editor()).not.toHaveAttribute('data-timeout-notice');
    expect(editor()).toHaveClass('empty:before:text-fg-faint');
    expect(screen.getByRole('button', { name: 'Regalo' })).not.toHaveAttribute('aria-disabled');
    // Sin aislamiento, tocar la barra no avisa nada.
    fireEvent.click(editor());
    expect(screen.queryByText(/No podés enviar mensajes: estás aislado/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Agregar reacción' })).toBeInTheDocument();
  });

  it('un canal de solo lectura (sin aislamiento) mantiene su cartel de siempre', async () => {
    render(view(['VIEW_CHANNEL']));
    await screen.findByText('Mi mensaje');
    expect(
      screen.getByText('No tenés permiso para enviar mensajes en este canal'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Estás aislado/)).toBeNull();
    // Sin el amarillo de aviso ni el aviso al tocar: queda como siempre.
    expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general');
    expect(editor()).toHaveClass('empty:before:text-fg-faint');
    expect(document.querySelector('[data-composer-locked]')).toHaveClass('text-fg-faint');
    fireEvent.click(editor());
    expect(screen.queryByText(/No podés enviar mensajes: estás aislado/)).toBeNull();
  });

  it('el 403 member_timed_out al enviar actualiza el estado con el until del error', async () => {
    vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('member is timed out', 403, {
        error: { code: 'member_timed_out', message: 'x', until: UNTIL },
      }),
    );
    render(view(['VIEW_CHANNEL', 'SEND_MESSAGES']));
    await screen.findByText('Mi mensaje');
    editor().append(document.createTextNode('hola'));
    fireEvent.input(editor());
    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));
    await waitFor(() => expect(timeout.report).toHaveBeenCalledWith('server-1', UNTIL));
  });
});
