import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { VoiceRoom } from './VoiceRoom';

const voice = vi.hoisted(() => ({ value: {} as VoiceContextValue }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));
vi.mock('../../state/ServerDirectoryContext', () => ({ useServerName: () => 'Night Coders' }));
vi.mock('./VoiceChatPanel', () => ({
  VoiceChatPanel: ({ channelId, serverId }: { channelId: string; serverId: string }) => (
    <aside aria-label="chat de voz">{`${serverId}:${channelId}`}</aside>
  ),
}));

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
  canPublish: true,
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
  activeCall: null,
  incomingCall: null,
  callNotice: null,
  startCall: vi.fn().mockResolvedValue(undefined),
  acceptCall: vi.fn().mockResolvedValue(undefined),
  rejectCall: vi.fn().mockResolvedValue(undefined),
  dismissCallNotice: vi.fn(),
  locallyMuted: {},
  toggleLocalMute: vi.fn(),
  localVolumes: {},
  setLocalVolume: vi.fn(),
  ...over,
});

const connected = (over: Partial<VoiceContextValue> = {}) =>
  base({
    status: 'connected',
    isRoomOpen: true,
    activeChannel: { id: 'c', name: 'Sala creativa', serverId: 's' },
    ...over,
  });

const track = (id: string) => ({ id, attach: vi.fn(), detach: vi.fn(() => []) });
const camera = (identity: string, isLocal = false) => ({
  identity,
  name: `Nombre ${identity}`,
  isLocal,
  track: track(
    `camara-${identity}`,
  ) as unknown as VoiceContextValue['cameraShares'][number]['track'],
});
const share = (identity: string, isLocal = false) => ({
  identity,
  name: `Nombre ${identity}`,
  isLocal,
  track: track(identity) as unknown as VoiceContextValue['screenShares'][number]['track'],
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

describe('VoiceRoom', () => {
  it('cerrada no renderiza nada', () => {
    voice.value = base({
      status: 'connected',
      activeChannel: { id: 'c', name: 'C', serverId: 's' },
    });
    const { container } = render(<VoiceRoom />);
    expect(container).toBeEmptyDOMElement();
  });

  it('muestra el canal, el server, la cantidad de gente y "EN VIVO"', () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true }), person('beto'), person('ana')],
    });
    render(<VoiceRoom />);

    expect(screen.getByRole('heading', { name: 'Sala creativa' })).toBeInTheDocument();
    expect(screen.getByText('Night Coders · 3 participantes')).toBeInTheDocument();
    expect(screen.getByText('EN VIVO')).toBeInTheDocument();
  });

  it('sin pantalla compartida arma una cuadricula con toda la llamada', () => {
    const betoCamera = camera('beto');
    voice.value = connected({
      callParticipants: [
        person('me', { isLocal: true }),
        person('beto', { camera: betoCamera }),
        person('ana'),
      ],
      cameraShares: [betoCamera],
    });
    const { container } = render(<VoiceRoom />);

    expect(container.querySelectorAll('figure')).toHaveLength(3);
    const video = screen.getByLabelText('Cámara de Nombre beto');
    expect(betoCamera.track.attach).toHaveBeenCalledWith(video);
    // ana y yo no tenemos camara: se ve la inicial de cada nombre.
    expect(container.querySelectorAll('figure')[1]).toHaveTextContent('N');
    // camera off: chip con el avatar y el fondo difuminado.
    expect(container.querySelectorAll('[data-avatar-backdrop]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-avatar-chip]')).toHaveLength(2);
  });

  it('las tarjetas de la cuadricula tienen tamano fijo segun cuanta gente hay', () => {
    voice.value = connected({
      callParticipants: [
        person('me', { isLocal: true }),
        person('beto'),
        person('ana'),
        person('caro'),
      ],
    });
    const { container } = render(<VoiceRoom />);
    const grid = container.querySelector('[data-voice-grid]') as HTMLElement;

    // 4 personas: 2 columnas de ancho fijo y filas de alto fijo (no 1fr que estira todo).
    expect(grid.style.gridTemplateColumns).toMatch(/^repeat\(2, \d+px\)$/);
    expect(grid.style.gridAutoRows).toMatch(/^\d+px$/);
  });

  it('marca a quien habla y a quien esta silenciado', () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true }), person('beto'), person('ana')],
      speaking: { beto: true },
      liveMuted: { ana: true },
    });
    const { container } = render(<VoiceRoom />);
    const figures = container.querySelectorAll('figure');

    expect(figures[0]).toHaveAttribute('data-speaking', 'true'); // beto, primero (yo al final)
    expect(figures[0]).toHaveTextContent('HABLANDO');
    expect(figures[1]).not.toHaveAttribute('data-speaking');
    expect(figures[1].querySelector('[aria-label="Micrófono silenciado"]')).not.toBeNull();
  });

  it('con mucha gente pagina la cuadricula con flechitas: no hay que scrollear', async () => {
    const people = Array.from({ length: 10 }, (_, index) => person(`p${index}`));
    voice.value = connected({ callParticipants: people });
    const { container } = render(<VoiceRoom />);

    expect(container.querySelectorAll('figure')).toHaveLength(9);
    expect(screen.getByText('1 de 2')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Página siguiente de participantes' }),
    );
    expect(container.querySelectorAll('figure')).toHaveLength(1);
    expect(screen.getByText('2 de 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Página anterior de participantes' }));
    expect(container.querySelectorAll('figure')).toHaveLength(9);
  });

  it('con pantalla compartida muestra el video grande y la gente abajo en una fila', () => {
    const betoShare = share('beto');
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true }), person('beto')],
      screenShares: [betoShare],
    });
    render(<VoiceRoom />);

    const video = screen.getByLabelText('Nombre beto está compartiendo su pantalla');
    expect(betoShare.track.attach).toHaveBeenCalledWith(video);
    const rail = screen.getByRole('complementary', { name: 'Participantes de la sala' });
    expect(rail.querySelectorAll('figure')).toHaveLength(2);
  });

  it('con pantalla compartida y mucha gente pagina la fila con flechitas', async () => {
    const people = Array.from({ length: 6 }, (_, index) =>
      person(`p${index}`, { isLocal: index === 0 }),
    );
    voice.value = connected({ callParticipants: people, screenShares: [share('beto')] });
    render(<VoiceRoom />);

    const rail = screen.getByRole('complementary', { name: 'Participantes de la sala' });
    expect(rail.querySelectorAll('figure')).toHaveLength(5);
    expect(rail).toHaveTextContent('1/2');

    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(rail.querySelectorAll('figure')).toHaveLength(1);
    expect(rail).toHaveTextContent('2/2');

    await userEvent.click(screen.getByRole('button', { name: 'Página anterior' }));
    expect(rail.querySelectorAll('figure')).toHaveLength(5);
  });

  it('separa la pantalla de la fila con una barra que redimensiona el video', () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true }), person('beto')],
      screenShares: [share('beto')],
    });
    render(<VoiceRoom />);

    const rail = screen.getByRole('complementary', { name: 'Participantes de la sala' });
    const before = Number.parseFloat(rail.style.height);
    const separator = screen.getByRole('separator', {
      name: 'Ajustar el tamaño de la pantalla compartida',
    });

    // Arriba/abajo cambian el alto de la fila (y por lo tanto el del video).
    fireEvent.keyDown(separator, { key: 'ArrowUp' });
    expect(Number.parseFloat(rail.style.height)).toBe(before + 24);
    fireEvent.keyDown(separator, { key: 'ArrowDown' });
    expect(Number.parseFloat(rail.style.height)).toBe(before);

    // Home/End van a los extremos permitidos.
    fireEvent.keyDown(separator, { key: 'Home' });
    expect(Number.parseFloat(rail.style.height)).toBe(96);
    fireEvent.keyDown(separator, { key: 'End' });
    expect(Number.parseFloat(rail.style.height)).toBeGreaterThan(before);
  });

  it('con varias pantallas deja elegir cual mirar', async () => {
    const mine = share('me', true);
    const beto = share('beto');
    voice.value = connected({
      activeChannel: { id: 'c', name: 'Sala creativa', serverId: 's' },
      callParticipants: [person('me', { isLocal: true }), person('beto')],
      screenShares: [mine, beto],
    });
    render(<VoiceRoom />);

    expect(screen.getByLabelText('Nombre beto está compartiendo su pantalla')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tu pantalla' }));
    expect(screen.getByLabelText('Estás compartiendo tu pantalla')).toBeInTheDocument();
    expect(mine.track.attach).toHaveBeenCalled();
  });

  it('si cerre la pantalla avisa y permite volver a verla', async () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true })],
      screenShares: [share('beto')],
      closedScreenShares: { beto: true },
    });
    render(<VoiceRoom />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Volver a ver la pantalla compartida' }),
    );
    expect(voice.value.watchScreenShare).toHaveBeenCalledWith('beto');
  });

  it('los controles de la sala llaman a las acciones de voz', async () => {
    voice.value = connected({ callParticipants: [person('me', { isLocal: true })] });
    render(<VoiceRoom />);

    await userEvent.click(screen.getByRole('button', { name: 'Silenciar micrófono' }));
    await userEvent.click(screen.getByRole('button', { name: 'Encender cámara' }));
    await userEvent.click(screen.getByRole('button', { name: 'Compartir pantalla' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salir del canal de voz' }));

    expect(voice.value.toggleMute).toHaveBeenCalled();
    expect(voice.value.toggleCamera).toHaveBeenCalled();
    expect(voice.value.toggleScreenShare).toHaveBeenCalled();
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('la X cierra la sala sin cortar la llamada', async () => {
    voice.value = connected({ callParticipants: [person('me', { isLocal: true })] });
    render(<VoiceRoom />);

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sala de voz' }));
    expect(voice.value.closeRoom).toHaveBeenCalled();
    expect(voice.value.leave).not.toHaveBeenCalled();
  });

  it('Escape cierra la sala', async () => {
    voice.value = connected({ callParticipants: [person('me', { isLocal: true })] });
    render(<VoiceRoom />);

    await userEvent.keyboard('{Escape}');
    expect(voice.value.closeRoom).toHaveBeenCalled();
  });

  it('muestra los errores de la llamada adentro de la sala', () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true })],
      error: 'Se cortó tu conexión al canal de voz.',
      micError: 'No pudimos usar tu micrófono.',
    });
    render(<VoiceRoom />);

    expect(screen.getByRole('alert')).toHaveTextContent('Se cortó tu conexión al canal de voz.');
    expect(screen.getByRole('status')).toHaveTextContent('No pudimos usar tu micrófono.');
  });
});

describe('VoiceRoom: pantalla completa', () => {
  const requestFullscreen = vi.fn(() => Promise.resolve());
  const exitFullscreen = vi.fn(() => Promise.resolve());
  let fullscreenElement: Element | null = null;

  beforeEach(() => {
    fullscreenElement = null;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
  });

  afterEach(() => {
    requestFullscreen.mockClear();
    exitFullscreen.mockClear();
    Reflect.deleteProperty(document, 'fullscreenElement');
    Reflect.deleteProperty(document, 'exitFullscreen');
    Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
  });

  const sharing = () => {
    voice.value = connected({
      callParticipants: [person('me', { isLocal: true }), person('beto')],
      screenShares: [share('beto')],
    });
  };

  it('el mismo botón entra y sale de pantalla completa', async () => {
    sharing();
    render(<VoiceRoom />);
    const video = screen.getByLabelText('Nombre beto está compartiendo su pantalla');
    const box = video.parentElement as HTMLElement;

    await userEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(requestFullscreen).toHaveBeenCalledTimes(1);

    // El navegador entra y avisa; el botón pasa a ofrecer la salida.
    fullscreenElement = box;
    fireEvent(document, new Event('fullscreenchange'));
    const exit = screen.getByRole('button', { name: 'Salir de pantalla completa' });

    await userEvent.click(exit);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);

    // Al salir, vuelve a quedar disponible para entrar de nuevo.
    fullscreenElement = null;
    fireEvent(document, new Event('fullscreenchange'));
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();
  });

  it('si el navegador sale con Escape, el botón se actualiza solo', () => {
    sharing();
    render(<VoiceRoom />);
    const video = screen.getByLabelText('Nombre beto está compartiendo su pantalla');

    fullscreenElement = video.parentElement;
    fireEvent(document, new Event('fullscreenchange'));
    expect(screen.getByRole('button', { name: 'Salir de pantalla completa' })).toBeInTheDocument();

    fullscreenElement = null;
    fireEvent(document, new Event('fullscreenchange'));
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();
  });

  it('abre y cierra el chat de texto del canal al costado de la sala', async () => {
    voice.value = connected({ callParticipants: [person('me', { isLocal: true })] });
    render(<VoiceRoom />);

    await userEvent.click(screen.getByRole('button', { name: 'Abrir el chat del canal' }));
    expect(screen.getByRole('complementary', { name: 'chat de voz' })).toHaveTextContent('s:c');
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar el chat del canal' }));
    expect(screen.queryByRole('complementary', { name: 'chat de voz' })).toBeNull();
  });

  it('en una llamada privada no hay chat de canal', () => {
    voice.value = connected({
      activeCall: {
        id: 'call-1',
        conversationId: 'conv-1',
        peer: { id: 'p', name: 'Peer', avatar_url: null },
        role: 'caller',
        phase: 'active',
      } as unknown as VoiceContextValue['activeCall'],
    });
    render(<VoiceRoom />);
    expect(screen.queryByRole('button', { name: 'Abrir el chat del canal' })).toBeNull();
  });
});
