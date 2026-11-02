import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { CameraGrid } from './CameraGrid';
import { ScreenShareStage } from './ScreenShareStage';
import { VoiceStatusBar as VoiceBar } from './VoiceStatusBar';
import { VoiceParticipantList } from './VoiceParticipantList';

const voice = vi.hoisted(() => ({ value: {} as VoiceContextValue }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));

const base = (over: Partial<VoiceContextValue> = {}): VoiceContextValue => ({
  status: 'idle',
  activeChannel: null,
  isRoomOpen: false,
  openRoom: vi.fn(),
  closeRoom: vi.fn(),
  isMuted: false,
  liveMuted: {},
  speaking: {},
  error: null,
  micError: null,
  canShareScreen: true,
  isSharingScreen: false,
  screenShares: [],
  liveStreaming: {},
  screenError: null,
  closedScreenShares: {},
  screenFocus: null,
  isCameraOn: false,
  cameraShares: [],
  cameraError: null,
  callParticipants: [],
  join: vi.fn(),
  leave: vi.fn().mockResolvedValue(undefined),
  toggleMute: vi.fn().mockResolvedValue(undefined),
  toggleCamera: vi.fn().mockResolvedValue(undefined),
  toggleScreenShare: vi.fn().mockResolvedValue(undefined),
  closeScreenShare: vi.fn(),
  watchScreenShare: vi.fn(),
  dismissError: vi.fn(),
  ...over,
});

describe('VoiceBar', () => {
  it('no se muestra si no hay conexión ni errores', () => {
    voice.value = base();
    const { container } = render(<VoiceBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it('conectado: muestra el canal y permite silenciar y salir', async () => {
    voice.value = base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);

    expect(screen.getByText('Voz conectada')).toBeInTheDocument();
    expect(screen.getByText('General')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /silenciar micrófono/i }));
    expect(voice.value.toggleMute).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /salir del canal de voz/i }));
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('el canal debajo de "Voz conectada" abre la sala completa', async () => {
    voice.value = base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);

    await userEvent.click(screen.getByRole('button', { name: /abrir la sala de voz/i }));
    expect(voice.value.openRoom).toHaveBeenCalled();
  });

  it('silenciado: el botón lo indica con aria-pressed y ofrece reactivar', () => {
    voice.value = base({
      status: 'connected',
      isMuted: true,
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);
    expect(screen.getByRole('button', { name: /activar micrófono/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('los botones son íconos (micrófono y teléfono), sin texto visible', () => {
    voice.value = base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);
    const mic = screen.getByRole('button', { name: /silenciar micrófono/i });
    const hangUp = screen.getByRole('button', { name: /salir del canal de voz/i });
    expect(mic.querySelector('svg')).not.toBeNull();
    expect(hangUp.querySelector('svg')).not.toBeNull();
    expect(mic).toHaveTextContent('');
    expect(hangUp).toHaveTextContent('');
    // sin tachar: arco y pie (el cuerpo es un rect)
    expect(mic.querySelectorAll('path')).toHaveLength(2);
  });

  it('silenciado: el ícono del micrófono aparece tachado', () => {
    voice.value = base({
      status: 'connected',
      isMuted: true,
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);
    const mic = screen.getByRole('button', { name: /activar micrófono/i });
    expect(mic.querySelectorAll('path')).toHaveLength(3); // + la línea diagonal
  });

  it('conectando: el botón de mute está deshabilitado', () => {
    voice.value = base({
      status: 'connecting',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
    });
    render(<VoiceBar />);
    expect(screen.getByText('Conectando…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /silenciar micrófono/i })).toBeDisabled();
  });

  it('muestra el error (ej. sin permiso) en un alert y se puede cerrar', async () => {
    voice.value = base({ error: 'No tenés permiso para conectarte a este canal de voz.' });
    render(<VoiceBar />);

    expect(screen.getByRole('alert')).toHaveTextContent('No tenés permiso');
    await userEvent.click(screen.getByRole('button', { name: /cerrar aviso/i }));
    expect(voice.value.dismissError).toHaveBeenCalled();
  });

  it('avisa si el micrófono no está disponible (entró como oyente)', () => {
    voice.value = base({
      status: 'connected',
      micError: 'No pudimos usar tu micrófono.',
      activeChannel: { id: 'c', name: 'G', serverId: 's' },
    });
    render(<VoiceBar />);
    expect(screen.getByRole('status')).toHaveTextContent('No pudimos usar tu micrófono.');
  });
});

describe('VoiceBar — compartir pantalla', () => {
  const connected = (over: Partial<VoiceContextValue> = {}) =>
    base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
      ...over,
    });

  it('ofrece compartir pantalla y llama a toggleScreenShare', async () => {
    voice.value = connected();
    render(<VoiceBar />);
    const share = screen.getByRole('button', { name: 'Compartir pantalla' });
    expect(share).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(share);
    expect(voice.value.toggleScreenShare).toHaveBeenCalled();
  });

  it('compartiendo: el botón pasa a "Dejar de compartir pantalla"', () => {
    voice.value = connected({ isSharingScreen: true });
    render(<VoiceBar />);
    expect(screen.getByRole('button', { name: 'Dejar de compartir pantalla' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sin soporte del navegador (móvil) no se ofrece el botón', () => {
    voice.value = connected({ canShareScreen: false });
    render(<VoiceBar />);
    expect(screen.queryByRole('button', { name: /compartir pantalla/i })).not.toBeInTheDocument();
  });

  it('muestra el error de compartir pantalla', () => {
    voice.value = connected({ screenError: 'No pudimos compartir tu pantalla.' });
    render(<VoiceBar />);
    expect(screen.getByRole('status')).toHaveTextContent('No pudimos compartir tu pantalla.');
  });
});

describe('VoiceBar — camara', () => {
  const connected = (over: Partial<VoiceContextValue> = {}) =>
    base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'General', serverId: 's' },
      ...over,
    });

  it('CA1: el botón enciende la camara', async () => {
    voice.value = connected();
    render(<VoiceBar />);
    const camera = screen.getByRole('button', { name: 'Encender cámara' });
    expect(camera).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(camera);
    expect(voice.value.toggleCamera).toHaveBeenCalled();
  });

  it('CA2: con la camara encendida el botón la apaga y no toca el micrófono', async () => {
    voice.value = connected({ isCameraOn: true });
    render(<VoiceBar />);
    const camera = screen.getByRole('button', { name: 'Apagar cámara' });
    expect(camera).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(camera);
    expect(voice.value.toggleCamera).toHaveBeenCalled();
    expect(voice.value.toggleMute).not.toHaveBeenCalled();
  });

  it('muestra el error de la camara', () => {
    voice.value = connected({ cameraError: 'No pudimos usar tu cámara.' });
    render(<VoiceBar />);
    expect(screen.getByRole('status')).toHaveTextContent('No pudimos usar tu cámara.');
  });
});

describe('CameraGrid', () => {
  const track = (id: string) => ({ id, attach: vi.fn(), detach: vi.fn(() => []) });
  const camera = (identity: string, isLocal = false) => ({
    identity,
    name: `Nombre ${identity}`,
    isLocal,
    track: track(
      `camara-${identity}`,
    ) as unknown as VoiceContextValue['cameraShares'][number]['track'],
  });
  const person = (
    identity: string,
    over: Partial<VoiceContextValue['callParticipants'][number]> = {},
  ) => ({
    identity,
    name: `Nombre ${identity}`,
    avatarUrl: null,
    isLocal: false,
    camera: null,
    ...over,
  });

  it('CA2: sin camaras encendidas no renderiza nada', () => {
    voice.value = base({ callParticipants: [person('beto')] });
    const { container } = render(<CameraGrid />);
    expect(container).toBeEmptyDOMElement();
  });

  it('CA1: muestra la camara de otro en un <video> y la suelta al desmontar', () => {
    const beto = camera('beto');
    voice.value = base({
      cameraShares: [beto],
      callParticipants: [person('beto', { camera: beto })],
    });
    const { unmount } = render(<CameraGrid />);

    const video = screen.getByLabelText('Cámara de Nombre beto');
    expect(beto.track.attach).toHaveBeenCalledWith(video);
    expect(video).not.toHaveAttribute('data-mirrored');

    unmount();
    expect(beto.track.detach).toHaveBeenCalledWith(video);
  });

  it('mi camara se ve espejada', () => {
    const me = camera('me', true);
    voice.value = base({
      cameraShares: [me],
      callParticipants: [person('me', { isLocal: true, camera: me })],
    });
    render(<CameraGrid />);
    expect(screen.getByLabelText('Tu cámara')).toHaveAttribute('data-mirrored');
  });

  it('muestra una cuadricula con una tarjeta por persona: video o avatar', () => {
    const beto = camera('beto');
    voice.value = base({
      cameraShares: [beto],
      callParticipants: [
        person('beto', { camera: beto }),
        person('caro', { avatarUrl: 'http://x/caro.png' }),
        person('ana'),
      ],
    });
    render(<CameraGrid />);

    const region = screen.getByRole('region', { name: 'Cámaras' });
    expect(region.querySelectorAll('figure')).toHaveLength(3);
    expect(region.querySelector('video')).not.toBeNull(); // beto: video
    expect(region.querySelector('img')).toHaveAttribute('src', 'http://x/caro.png'); // caro: avatar
    expect(region.querySelector('[data-avatar-initial]')).toHaveTextContent('N'); // ana: inicial de "Nombre ana"
  });

  it('marca a quien habla (aro verde) y el micrófono silenciado', () => {
    const beto = camera('beto');
    voice.value = base({
      cameraShares: [beto],
      callParticipants: [person('beto', { camera: beto }), person('ana')],
      speaking: { beto: true },
      liveMuted: { ana: true },
    });
    const { container } = render(<CameraGrid />);
    const [betoTile, anaTile] = container.querySelectorAll('figure');
    expect(betoTile).toHaveAttribute('data-speaking', 'true');
    expect(anaTile).not.toHaveAttribute('data-speaking');
    expect(anaTile.querySelector('svg')).not.toBeNull();
  });
});

describe('ScreenShareStage', () => {
  const track = (id: string) => ({ id, attach: vi.fn(), detach: vi.fn(() => []) });
  const share = (identity: string, isLocal = false) => ({
    identity,
    name: `Nombre ${identity}`,
    isLocal,
    track: track(identity) as unknown as VoiceContextValue['screenShares'][number]['track'],
  });

  it('CA2: sin pantallas compartidas no renderiza nada', () => {
    voice.value = base();
    const { container } = render(<ScreenShareStage />);
    expect(container).toBeEmptyDOMElement();
  });

  it('CA1: muestra la pantalla de otro en un <video> y la suelta al desmontar', () => {
    const beto = share('beto');
    voice.value = base({ screenShares: [beto] });
    const { unmount } = render(<ScreenShareStage />);

    expect(screen.getByRole('region', { name: 'Pantalla compartida' })).toHaveTextContent(
      'Pantalla de Nombre beto',
    );
    const video = screen.getByLabelText('Pantalla de Nombre beto');
    expect(beto.track.attach).toHaveBeenCalledWith(video);

    unmount();
    expect(beto.track.detach).toHaveBeenCalledWith(video);
  });

  it('con varias pantallas prefiere la de otro y deja elegir', async () => {
    const mine = share('me', true);
    const beto = share('beto');
    voice.value = base({ screenShares: [mine, beto] });
    render(<ScreenShareStage />);

    expect(screen.getByText('Pantalla de Nombre beto')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tu pantalla' }));
    expect(screen.getByText('Estás compartiendo tu pantalla')).toBeInTheDocument();
    expect(mine.track.attach).toHaveBeenCalled();
  });

  it('se puede cerrar la pantalla que estoy mirando', async () => {
    voice.value = base({ screenShares: [share('beto')] });
    render(<ScreenShareStage />);

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar pantalla de Nombre beto' }));
    expect(voice.value.closeScreenShare).toHaveBeenCalledWith('beto');
  });

  it('una pantalla cerrada no se muestra; si todas están cerradas no hay panel', () => {
    voice.value = base({
      screenShares: [share('beto'), share('ana')],
      closedScreenShares: { beto: true },
    });
    const { rerender, container } = render(<ScreenShareStage />);
    expect(screen.getByText('Pantalla de Nombre ana')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Elegir pantalla' })).not.toBeInTheDocument();

    voice.value = base({ screenShares: [share('beto')], closedScreenShares: { beto: true } });
    rerender(<ScreenShareStage />);
    expect(container).toBeEmptyDOMElement();
  });

  it('pedir ver una pantalla la pone al frente y despliega el panel', async () => {
    const shares = [share('beto'), share('ana')];
    voice.value = base({ screenShares: shares });
    const { rerender } = render(<ScreenShareStage />);
    await userEvent.click(screen.getByRole('button', { name: 'Minimizar pantalla compartida' }));

    voice.value = base({ screenShares: shares, screenFocus: { identity: 'ana' } });
    rerender(<ScreenShareStage />);

    expect(screen.getByLabelText('Pantalla de Nombre ana')).toBeInTheDocument();
  });

  describe('mover el panel', () => {
    beforeEach(() => {
      window.localStorage.clear();
      Object.assign(window, { innerWidth: 1000, innerHeight: 800 });
    });
    const panel = () => screen.getByRole('region', { name: 'Pantalla compartida' });
    const header = () => panel().querySelector('header')!;

    it('arrastrando la barra de arriba lo lleva a donde suelto y lo recuerda', () => {
      voice.value = base({ screenShares: [share('beto')] });
      const { unmount } = render(<ScreenShareStage />);
      expect(panel().style.left).toBe(''); // sin mover: su esquina por CSS

      fireEvent.pointerDown(header(), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(header(), { pointerId: 1, clientX: 210, clientY: 310 });
      fireEvent.pointerUp(header(), { pointerId: 1, clientX: 210, clientY: 310 });

      expect(panel().style.left).toBe('200px');
      expect(panel().style.top).toBe('300px');
      unmount();

      // Otra sesion de la misma persona: aparece donde lo dejo.
      render(<ScreenShareStage />);
      expect(panel().style.left).toBe('200px');
      expect(panel().style.top).toBe('300px');
    });

    it('nunca queda fuera de la ventana', () => {
      voice.value = base({ screenShares: [share('beto')] });
      render(<ScreenShareStage />);

      fireEvent.pointerDown(header(), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(header(), { pointerId: 1, clientX: 5000, clientY: -500 });
      fireEvent.pointerUp(header(), { pointerId: 1 });

      expect(panel().style.left).toBe('992px'); // 1000 - margen de 8 (en jsdom el panel mide 0)
      expect(panel().style.top).toBe('8px');
    });

    it('los botones de la barra no arrastran', async () => {
      voice.value = base({ screenShares: [share('beto')] });
      render(<ScreenShareStage />);
      const minimize = screen.getByRole('button', { name: 'Minimizar pantalla compartida' });

      fireEvent.pointerDown(minimize, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(header(), { pointerId: 1, clientX: 300, clientY: 300 });

      expect(panel().style.left).toBe('');
    });

    it('con el teclado: flechas sobre la manija lo mueven e Inicio lo devuelve a la esquina', async () => {
      voice.value = base({ screenShares: [share('beto')] });
      render(<ScreenShareStage />);
      const grip = screen.getByRole('button', { name: 'Mover panel' });

      grip.focus();
      await userEvent.keyboard('{ArrowRight}{ArrowDown}');
      // Parte de donde esta el panel (en jsdom, 0,0) y avanza 24px por tecla; la primera
      // tecla ya lo encaja en el margen minimo de 8px, por eso top = 8 + 24.
      expect(panel().style.left).toBe('24px');
      expect(panel().style.top).toBe('32px');

      await userEvent.keyboard('{Home}');
      expect(panel().style.left).toBe('');
      expect(window.localStorage.getItem('discordia:screen-share-position')).toBeNull();
    });
  });

  it('se puede minimizar sin dejar de recibirla', async () => {
    voice.value = base({ screenShares: [share('beto')] });
    render(<ScreenShareStage />);

    await userEvent.click(screen.getByRole('button', { name: 'Minimizar pantalla compartida' }));
    expect(screen.queryByLabelText('Pantalla de Nombre beto')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostrar pantalla compartida' })).toBeInTheDocument();
  });
});

describe('VoiceParticipantList (SCRUM-24 CA1)', () => {
  const people = [
    { userId: 'a', name: 'Ana', avatarUrl: null, muted: false, joinedAt: '' },
    { userId: 'b', name: 'Beto', avatarUrl: 'http://x/b.png', muted: true, joinedAt: '' },
  ];

  it('lista nombres, con inicial si no hay avatar', () => {
    render(<VoiceParticipantList participants={people} />);
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('Beto')).toBeInTheDocument();
  });

  it('sin datos en vivo NO marca a nadie como silenciado (el snapshot está desactualizado)', () => {
    // Beto viene con muted: true en el snapshot, pero es un dato viejo: no se muestra.
    render(<VoiceParticipantList participants={people} />);
    expect(screen.queryByRole('img', { name: /silenciado/i })).not.toBeInTheDocument();
  });

  it('con datos en vivo marca como silenciado solo a quien lo está', () => {
    render(<VoiceParticipantList liveMuted={{ a: true, b: false }} participants={people} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toContainElement(screen.getAllByRole('img', { name: /silenciado/i })[0]);
    expect(screen.getAllByRole('img', { name: /silenciado/i })).toHaveLength(1);
  });

  it('enciende el aro verde de quien está hablando', () => {
    render(<VoiceParticipantList speaking={{ b: true }} participants={people} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).not.toHaveAttribute('data-speaking');
    expect(items[1]).toHaveAttribute('data-speaking', 'true');
  });

  it('quien está silenciado no se muestra como hablando', () => {
    render(
      <VoiceParticipantList liveMuted={{ b: true }} speaking={{ b: true }} participants={people} />,
    );
    expect(screen.getAllByRole('listitem')[1]).not.toHaveAttribute('data-speaking');
  });

  it('sin participantes no renderiza nada', () => {
    const { container } = render(<VoiceParticipantList participants={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('marca "EN VIVO" a quien comparte pantalla según la presencia', () => {
    render(<VoiceParticipantList participants={[{ ...people[0], streaming: true }, people[1]]} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toContainElement(screen.getByRole('img', { name: 'Compartiendo pantalla' }));
    expect(screen.getAllByRole('img', { name: 'Compartiendo pantalla' })).toHaveLength(1);
  });

  it('en el canal activo manda el dato en vivo del SFU', () => {
    render(
      <VoiceParticipantList
        liveStreaming={{ b: true }}
        participants={[{ ...people[0], streaming: true }, people[1]]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[1]).toContainElement(screen.getByRole('img', { name: 'Compartiendo pantalla' }));
    expect(screen.getAllByRole('img', { name: 'Compartiendo pantalla' })).toHaveLength(1);
  });

  it('en mi canal, "EN VIVO" es un botón que abre la pantalla de esa persona', async () => {
    const onWatchScreen = vi.fn();
    render(
      <VoiceParticipantList
        liveStreaming={{ a: true }}
        onWatchScreen={onWatchScreen}
        participants={people}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ver pantalla de Ana' }));
    expect(onWatchScreen).toHaveBeenCalledWith('a');
  });
});
