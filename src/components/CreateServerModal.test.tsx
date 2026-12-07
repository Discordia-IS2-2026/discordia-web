import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { clearServerTemplatesCache, serversApi } from '@discordia/core';
import type { Server, ServerTemplate } from '@discordia/core';
import { CreateServerModal } from './CreateServerModal';

const server = { id: 's1', name: 'Servidor de Ana' } as Server;

const backendStudy: ServerTemplate = {
  id: 'study',
  title: 'Grupo de estudio',
  emoji: '🍎',
  description: 'Reglas y recursos.',
  uncategorized: [],
  categories: [
    {
      name: 'Información',
      channels: [
        { name: 'bienvenida-y-reglas', type: 'TEXT' },
        { name: 'notas-y-recursos', type: 'TEXT' },
      ],
    },
    { name: 'Canales de voz', channels: [{ name: 'Sala de estudio 1', type: 'VOICE' }] },
  ],
};

beforeEach(() => {
  // Por defecto el backend no responde: el modal usa el respaldo local.
  vi.spyOn(serversApi, 'listTemplates').mockRejectedValue(new Error('offline'));
});

afterEach(() => {
  cleanup();
  clearServerTemplatesCache();
  vi.restoreAllMocks();
});

const setup = (props: Partial<Parameters<typeof CreateServerModal>[0]> = {}) => {
  const onCreate = vi.fn().mockResolvedValue(server);
  const onCreated = vi.fn();
  const onClose = vi.fn();
  const onJoinInstead = vi.fn();
  render(
    <CreateServerModal
      onClose={onClose}
      onCreate={onCreate}
      onCreated={onCreated}
      onJoinInstead={onJoinInstead}
      userName="Ana"
      {...props}
    />,
  );
  return { onCreate, onCreated, onClose, onJoinInstead, user: userEvent.setup() };
};

it('muestra la plantilla personalizada, las cuatro predeterminadas y unirse', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Crea tu servidor' })).toBeInTheDocument();
  for (const title of [
    'Crear mi plantilla',
    'Juegos',
    'A mis amigos',
    'Grupo de estudio',
    'Club escolar',
  ]) {
    expect(screen.getByRole('button', { name: title })).toBeInTheDocument();
  }
  expect(screen.getByRole('button', { name: 'Únete a un servidor' })).toBeInTheDocument();
});

it('crea un servidor con la plantilla elegida y el nombre sugerido por el público', async () => {
  const { onCreate, onCreated, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Grupo de estudio' }));
  expect(
    screen.getByRole('heading', { name: 'Cuéntanos más acerca de tu servidor' }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Para un club o comunidad' }));

  expect(screen.getByRole('heading', { name: 'Personaliza tu servidor' })).toBeInTheDocument();
  expect(screen.getByText('Grupo de estudio')).toBeInTheDocument();
  const input = screen.getByLabelText('Nombre del servidor');
  expect(input).toHaveValue('Comunidad de Ana');
  await user.clear(input);
  await user.type(input, '  Parcial de IS2  ');
  await user.click(screen.getByRole('button', { name: 'Crear' }));

  expect(onCreate).toHaveBeenCalledWith('Parcial de IS2', 'study');
  expect(onCreated).toHaveBeenCalledWith(server);
});

it('permite omitir la pregunta del público y usa la plantilla personalizada', async () => {
  const { onCreate, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Crear mi plantilla' }));
  await user.click(screen.getByRole('button', { name: 'omitir esta pregunta' }));
  expect(screen.getByLabelText('Nombre del servidor')).toHaveValue('Servidor de Ana');
  await user.click(screen.getByRole('button', { name: 'Crear' }));
  expect(onCreate).toHaveBeenCalledWith('Servidor de Ana', 'custom');
});

it('vuelve atrás sin perder la plantilla y deja cambiarla', async () => {
  const { onCreate, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Juegos' }));
  await user.click(screen.getByRole('button', { name: 'Para mí y mis amigos' }));
  await user.click(screen.getByRole('button', { name: 'Atrás' }));
  await user.click(screen.getByRole('button', { name: 'Atrás' }));
  await user.click(screen.getByRole('button', { name: 'Club escolar' }));
  await user.click(screen.getByRole('button', { name: 'Para mí y mis amigos' }));
  await user.click(screen.getByRole('button', { name: 'Crear' }));
  expect(onCreate).toHaveBeenCalledWith('Servidor de Ana', 'school');
});

it('no deja crear sin nombre y muestra el error del backend', async () => {
  const onCreate = vi.fn().mockRejectedValue(new Error('boom'));
  const { onCreated, user } = setup({ onCreate, userName: null });
  await user.click(screen.getByRole('button', { name: 'A mis amigos' }));
  await user.click(screen.getByRole('button', { name: 'omitir esta pregunta' }));
  expect(screen.getByRole('button', { name: 'Crear' })).toBeDisabled();
  await user.type(screen.getByLabelText('Nombre del servidor'), 'Amigos');
  await user.click(screen.getByRole('button', { name: 'Crear' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(onCreated).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Crear' })).toBeEnabled();
});

it('"Únete a un servidor" delega en el modal de unirse', async () => {
  const { onJoinInstead, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Únete a un servidor' }));
  expect(onJoinInstead).toHaveBeenCalledTimes(1);
});

it('pide confirmación al cerrar solo si se editó el nombre sugerido', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { onClose, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Juegos' }));
  await user.click(screen.getByRole('button', { name: 'omitir esta pregunta' }));
  await user.keyboard('{Escape}');
  expect(confirm).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);

  await user.type(screen.getByLabelText('Nombre del servidor'), ' X');
  await user.keyboard('{Escape}');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('muestra los canales que crea la plantilla cuando llegan del backend', async () => {
  vi.mocked(serversApi.listTemplates).mockResolvedValue([backendStudy]);
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Grupo de estudio' }));
  await user.click(screen.getByRole('button', { name: 'omitir esta pregunta' }));
  const preview = await screen.findByRole('list', { name: 'Canales que se van a crear' });
  expect(preview).toHaveTextContent('Información');
  expect(preview).toHaveTextContent('# bienvenida-y-reglas');
  expect(preview).toHaveTextContent('🔊 Sala de estudio 1');
  expect(screen.getByText('Reglas y recursos.')).toBeInTheDocument();
});

it('sin backend usa el respaldo: mismas tarjetas, sin vista previa de canales', async () => {
  const { onCreate, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Club escolar' }));
  await user.click(screen.getByRole('button', { name: 'omitir esta pregunta' }));
  expect(
    screen.queryByRole('list', { name: 'Canales que se van a crear' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Crear' }));
  expect(onCreate).toHaveBeenCalledWith('Servidor de Ana', 'school');
});
