import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, clearUserProfilesCache, serversApi, usersApi } from '@discordia/core';
import type { ServerMember, ServerReport, ServerSummary } from '@discordia/core';

import { createMockModerationService } from '../../services/mock/moderation';
import { AdminPanelHarness } from '../../test/AdminPanelHarness';
import type { AdminPanelOptions } from '../../test/AdminPanelHarness';

const OWNER = 'owner-id';
const server: ServerSummary = {
  id: 'server-1',
  name: 'Night Coders',
  ownerId: OWNER,
  iconUrl: null,
};
const names: Record<string, string> = { [OWNER]: 'Owner', luna: 'Luna', nico: 'Nico' };
const member = (userId: string): ServerMember => ({
  membershipId: `m-${userId}`,
  userId,
  joinedAt: '2026-10-01T00:00:00.000Z',
});
const report = (overrides: Partial<ServerReport> = {}): ServerReport => ({
  id: 'report-1',
  serverId: server.id,
  reporterId: 'nico',
  targetType: 'USER',
  targetUserId: 'luna',
  messageId: null,
  channelId: null,
  messageContent: null,
  reason: 'Spam en general',
  status: 'PENDING',
  createdAt: '2026-10-31T10:00:00.000Z',
  resolvedBy: null,
  resolvedAt: null,
  ...overrides,
});

function renderPanel(options: Partial<AdminPanelOptions> & Pick<AdminPanelOptions, 'services'>) {
  const onMembersChanged = vi.fn();
  render(
    <AdminPanelHarness
      canModerate
      isOwner
      onMembersChanged={onMembersChanged}
      server={server}
      tab="members"
      {...options}
    />,
  );
  return { onMembersChanged, user: userEvent.setup() };
}

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockImplementation(async (ids) =>
    ids.map((id) => ({ id, name: names[id] ?? id, avatar_url: null, bio: null })),
  );
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: server.id,
    permissions: [],
    canManage: false,
  });
});

describe('panel de administración: miembros', () => {
  it('banea con motivo después de confirmar, saca al miembro y avisa', async () => {
    const services = {
      moderation: createMockModerationService({ members: [member(OWNER), member('luna')] }),
    };
    const { user, onMembersChanged } = renderPanel({ services });

    await user.click(await screen.findByRole('button', { name: 'Banear a Luna' }));
    const dialog = screen.getByRole('dialog', { name: 'Banear a Luna' });
    await user.type(within(dialog).getByLabelText('Motivo (opcional)'), '  spam  ');
    await user.click(within(dialog).getByRole('button', { name: 'Banear' }));

    expect(await screen.findByText('Luna fue baneado.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Banear a Luna' })).not.toBeInTheDocument();
    expect(services.moderation.state.bans).toEqual([
      expect.objectContaining({ userId: 'luna', reason: 'spam' }),
    ]);
    expect(onMembersChanged).toHaveBeenCalled();
  });

  it('no ofrece moderar al owner ni a uno mismo', async () => {
    const services = { moderation: createMockModerationService({ members: [member(OWNER)] }) };
    renderPanel({ services });

    await screen.findByText('Owner');
    expect(screen.queryByRole('button', { name: /Banear a/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expulsar a/ })).not.toBeInTheDocument();
  });

  it('muestra el error del backend en la confirmación y permite reintentar', async () => {
    const services = {
      moderation: createMockModerationService(
        { members: [member(OWNER), member('luna')] },
        {
          failNext: {
            ban: new ApiError('forbidden', 403, { detail: 'target has an equal or higher role' }),
          },
        },
      ),
    };
    const { user } = renderPanel({ services });

    await user.click(await screen.findByRole('button', { name: 'Banear a Luna' }));
    await user.click(screen.getByRole('button', { name: 'Banear' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No podés moderar a alguien con un rol igual o superior al tuyo.',
    );

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Luna fue baneado.')).toBeVisible();
  });

  it('expulsa después de confirmar, actualiza miembros y no crea un ban', async () => {
    const services = {
      moderation: createMockModerationService({ members: [member(OWNER), member('luna')] }),
    };
    const kick = vi.spyOn(services.moderation, 'kick');
    const { user, onMembersChanged } = renderPanel({ services });

    await user.click(await screen.findByRole('button', { name: 'Expulsar a Luna' }));
    const dialog = screen.getByRole('dialog', { name: 'Expulsar a Luna' });
    expect(dialog).toHaveTextContent('Podrá volver con una invitación');
    expect(kick).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Expulsar' }));

    expect(await screen.findByText('Luna fue expulsado.')).toBeVisible();
    expect(kick).toHaveBeenCalledExactlyOnceWith(server.id, 'm-luna');
    expect(screen.queryByRole('button', { name: 'Expulsar a Luna' })).not.toBeInTheDocument();
    expect(services.moderation.state.bans).toEqual([]);
    expect(onMembersChanged).toHaveBeenCalledOnce();
  });

  it('filtra por nombre', async () => {
    const services = {
      moderation: createMockModerationService({
        members: [member(OWNER), member('luna'), member('nico')],
      }),
    };
    const { user } = renderPanel({ services });

    await screen.findByText('Nico');
    await user.type(screen.getByRole('searchbox', { name: 'Buscar miembros' }), 'lu');
    expect(screen.getByText('Luna')).toBeVisible();
    expect(screen.queryByText('Nico')).not.toBeInTheDocument();
  });
});

describe('panel de administración: baneados', () => {
  const ban = {
    id: 'ban-1',
    serverId: server.id,
    userId: 'luna',
    bannedBy: OWNER,
    reason: 'spam',
    createdAt: '2026-10-30T00:00:00.000Z',
  };

  it('desbanea con confirmación y muestra el estado vacío', async () => {
    const services = { moderation: createMockModerationService({ bans: [ban] }) };
    const { user } = renderPanel({ services, tab: 'bans' });

    await user.click(await screen.findByRole('button', { name: 'Desbanear a Luna' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Desbanear a Luna' })).getByRole('button', {
        name: 'Desbanear',
      }),
    );

    expect(await screen.findByText('No hay usuarios baneados')).toBeVisible();
    expect(services.moderation.state.bans).toEqual([]);
  });

  it('si otro moderador ya lo desbaneó (404), lo saca de la lista sin error', async () => {
    const services = { moderation: createMockModerationService({ bans: [ban] }) };
    const { user } = renderPanel({ services, tab: 'bans' });
    await user.click(await screen.findByRole('button', { name: 'Desbanear a Luna' }));
    services.moderation.state.bans = [];
    await user.click(screen.getByRole('button', { name: 'Desbanear' }));

    expect(await screen.findByText('Luna ya no estaba baneado.')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('panel de administración: ownership', () => {
  it('el owner envía la solicitud y la puede cancelar mientras está pendiente', async () => {
    const services = {
      moderation: createMockModerationService(
        { members: [member(OWNER), member('luna')] },
        { actorId: OWNER },
      ),
    };
    const { user } = renderPanel({ services, tab: 'ownership', currentUserId: OWNER });

    await user.click(await screen.findByRole('button', { name: 'Luna' }));
    const dialog = screen.getByRole('dialog', { name: 'Transferir ownership a Luna' });
    expect(dialog).toHaveTextContent('La propiedad cambia recién cuando la acepte');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar solicitud' }));

    expect(await screen.findByText(/Solicitud pendiente para/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Luna' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Cancelar solicitud' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Cancelar transferencia' })).getByRole('button', {
        name: 'Cancelar solicitud',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText(/Solicitud pendiente para/)).not.toBeInTheDocument(),
    );
    expect(services.moderation.state.transfers[0].status).toBe('CANCELLED');
  });

  it('a quien no es owner no le ofrece transferir', async () => {
    const services = { moderation: createMockModerationService() };
    renderPanel({ services, tab: 'ownership', isOwner: false, currentUserId: 'luna' });

    expect(
      await screen.findByText('Solo el propietario puede transferir el servidor.'),
    ).toBeVisible();
  });
});

describe('panel de administración: reportes', () => {
  it('resolver pide confirmación y saca el reporte de pendientes', async () => {
    const services = { moderation: createMockModerationService({ reports: [report()] }) };
    const { user } = renderPanel({ services, tab: 'reports' });

    await user.click(
      await screen.findByRole('button', { name: 'Marcar como resuelto: Usuario Luna' }),
    );
    expect(services.moderation.state.reports[0].status).toBe('PENDING');
    await user.click(screen.getByRole('button', { name: 'Marcar resuelto' }));

    expect(await screen.findByText('Reporte marcado como resuelto.')).toBeVisible();
    expect(screen.getByText('No hay reportes pendientes')).toBeVisible();
    expect(services.moderation.state.reports[0].status).toBe('RESOLVED');
  });

  it('muestra los adjuntos de un mensaje reportado aunque no tenga texto', async () => {
    const services = {
      moderation: createMockModerationService({
        reports: [
          report({
            targetType: 'MESSAGE',
            messageId: 'msg-1',
            channelId: 'general',
            messageContent: '',
            messageAttachments: [
              {
                url: 'https://media.test/attachment/foto.png',
                name: 'foto.png',
                contentType: 'image/png',
                sizeBytes: 2048,
              },
              {
                url: 'https://media.test/attachment/informe.pdf',
                name: 'informe.pdf',
                contentType: 'application/pdf',
                sizeBytes: 4096,
              },
            ],
          }),
        ],
      }),
    };
    renderPanel({ services, tab: 'reports' });

    const adjuntos = await screen.findByRole('list', { name: 'Adjuntos' });
    expect(within(adjuntos).getByRole('img', { name: 'foto.png' })).toBeVisible();
    expect(within(adjuntos).getByText('informe.pdf')).toBeVisible();
  });

  it('un reporte viejo de un mensaje sin texto avisa que el adjunto no está', async () => {
    const services = {
      moderation: createMockModerationService({
        reports: [report({ targetType: 'MESSAGE', messageId: 'msg-1', messageContent: '' })],
      }),
    };
    renderPanel({ services, tab: 'reports' });

    expect(await screen.findByText('Mensaje sin texto (adjunto no disponible).')).toBeVisible();
  });

  it('banear y resolver usa el motivo del reporte y hace las dos cosas', async () => {
    const services = {
      moderation: createMockModerationService({ members: [member('luna')], reports: [report()] }),
    };
    const { user } = renderPanel({ services, tab: 'reports' });

    await user.click(
      await screen.findByRole('button', { name: 'Banear y resolver: Usuario Luna' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Banear a Luna' });
    expect(within(dialog).getByLabelText('Motivo (opcional)')).toHaveValue('Spam en general');
    await user.click(within(dialog).getByRole('button', { name: 'Banear y resolver' }));

    expect(await screen.findByText('Baneaste a Luna y el reporte quedó resuelto.')).toBeVisible();
    expect(services.moderation.state.bans[0]).toMatchObject({ reason: 'Spam en general' });
    expect(services.moderation.state.reports[0].status).toBe('RESOLVED');
  });
});

describe('panel de administración: navegación', () => {
  it('las pestañas se recorren con las flechas y solo muestra las que corresponden', async () => {
    const services = { moderation: createMockModerationService() };
    const { user } = renderPanel({ services, tab: 'general', canModerate: false, isOwner: false });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'General',
      'Roles',
      'Ownership',
    ]);
    screen.getByRole('tab', { name: 'General' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('tab', { name: 'Roles' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Roles' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Ownership' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('panel de administración: actividad', () => {
  it('muestra las métricas y el gráfico al propietario o administrador', async () => {
    const activity = vi.spyOn(serversApi, 'getActivityMetrics').mockResolvedValue({
      serverId: server.id,
      period: '7d',
      from: '2026-10-26T00:00:00.000Z',
      to: '2026-11-02T12:00:00.000Z',
      activeMembers: 2,
      messagesSent: 4,
      newMembers: 1,
      hasActivity: true,
    });
    const growth = vi.spyOn(serversApi, 'getMemberGrowth').mockResolvedValue({
      serverId: server.id,
      period: '7d',
      from: '2026-10-27T00:00:00.000Z',
      to: '2026-11-02T12:00:00.000Z',
      points: [{ date: '2026-11-02', members: 2 }],
    });
    const services = { moderation: createMockModerationService() };
    renderPanel({ services, tab: 'activity' });

    expect(await screen.findByText('Evolución de miembros')).toBeVisible();
    expect(screen.getByText('Miembros activos')).toBeVisible();
    expect(activity).toHaveBeenCalledWith(server.id, '7d', expect.any(AbortSignal));
    expect(growth).toHaveBeenCalledWith(server.id, '7d', expect.any(AbortSignal));
  });

  it('no ofrece Actividad ni consulta métricas a quien no puede administrar', async () => {
    const activity = vi.spyOn(serversApi, 'getActivityMetrics');
    const growth = vi.spyOn(serversApi, 'getMemberGrowth');
    const services = { moderation: createMockModerationService() };
    renderPanel({ services, tab: 'activity', canModerate: false, isOwner: false });

    expect(await screen.findByRole('tabpanel', { name: 'General' })).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Actividad' })).not.toBeInTheDocument();
    expect(activity).not.toHaveBeenCalled();
    expect(growth).not.toHaveBeenCalled();
  });
});

describe('panel de administración: palabras prohibidas', () => {
  it('agrega y quita palabras en un borrador y las aplica recién al guardar', async () => {
    const moderation = createMockModerationService({ blockedWords: ['troll'] });
    const { user } = renderPanel({ services: { moderation }, tab: 'words' });

    const list = await screen.findByRole('list', { name: 'Palabras prohibidas' });
    expect(within(list).getByText('troll')).toBeVisible();
    const save = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText('Palabra a prohibir'), '  Spoiler{Enter}');
    await user.click(screen.getByRole('button', { name: 'Quitar «troll»' }));
    expect(within(list).getByText('spoiler')).toBeVisible();
    expect(within(list).queryByText('troll')).not.toBeInTheDocument();
    expect(screen.getByText(/Tenés cambios sin guardar/)).toBeVisible();
    // Hasta confirmar, la lista del servidor no cambia.
    expect(moderation.state.blockedWords).toEqual(['troll']);

    await user.click(save);
    await waitFor(() => expect(moderation.state.blockedWords).toEqual(['spoiler']));
    expect(await screen.findByText(/Lista actualizada/)).toBeVisible();
    expect(save).toBeDisabled();
  });

  it('no deja agregar frases ni repetidas y explica por qué', async () => {
    const moderation = createMockModerationService({ blockedWords: ['camión'] });
    const { user } = renderPanel({ services: { moderation }, tab: 'words' });
    const input = await screen.findByLabelText('Palabra a prohibir');

    await user.type(input, 'dos palabras{Enter}');
    expect(screen.getByText(/una sola palabra, solo con letras/)).toBeVisible();
    await user.clear(input);
    await user.type(input, 'CAMION{Enter}');
    expect(screen.getByText('Esa palabra ya está en la lista.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  it('descartar vuelve a la lista guardada', async () => {
    const moderation = createMockModerationService({ blockedWords: ['troll'] });
    const { user } = renderPanel({ services: { moderation }, tab: 'words' });

    await user.click(await screen.findByRole('button', { name: 'Quitar «troll»' }));
    expect(screen.getByText('No hay palabras prohibidas')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.getByText('troll')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  it('si guardar falla conserva el borrador y muestra el error', async () => {
    const moderation = createMockModerationService(
      { blockedWords: [] },
      { failNext: { updateBlockedWords: new ApiError('forbidden', 403, null) } },
    );
    const { user } = renderPanel({ services: { moderation }, tab: 'words' });

    await user.type(await screen.findByLabelText('Palabra a prohibir'), 'troll{Enter}');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tenés permiso para cambiar las palabras prohibidas de este servidor.',
    );
    expect(screen.getByText('troll')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
  });

  it('no ofrece la pestaña a quien no modera', async () => {
    const moderation = createMockModerationService({ blockedWords: ['troll'] });
    const read = vi.spyOn(moderation, 'getBlockedWords');
    renderPanel({ services: { moderation }, tab: 'words', canModerate: false, isOwner: false });

    expect(await screen.findByRole('tabpanel', { name: 'General' })).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Palabras prohibidas' })).not.toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });
});
