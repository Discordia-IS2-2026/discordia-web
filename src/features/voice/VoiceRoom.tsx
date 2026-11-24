import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';

import type { CallParticipant, ScreenShare } from '../../voice/VoiceContext';
import { useVoice } from '../../voice/useVoice';
import {
  CameraIcon,
  CompressIcon,
  ExpandIcon,
  HangUpIcon,
  MicIcon,
  ScreenShareIcon,
} from '../../components/voice/VoiceIcons';
import { useServerName } from '../../state/ServerDirectoryContext';
import { Icon } from '../../ui/Icon';
import { cx } from '../../ui/cx';
import { DESKTOP_QUERY, useMediaQuery } from '../../ui/useMediaQuery';
import { RoomParticipantTile, RoomScreenVideo } from './VoiceRoomTile';
import { VoiceChatPanel } from './VoiceChatPanel';
import { useFullscreen } from './useFullscreen';

/**
 * Sala de voz en pantalla completa, como el "stage" de Discord: la pantalla compartida
 * grande arriba y la gente en una fila debajo, separadas por una barra que se puede
 * arrastrar para darle mas espacio a una u otra. Sin pantallas compartidas se ve solo la
 * cuadricula de camaras/avatares.
 *
 * La cuadricula NUNCA scrollea y todas las tarjetas miden lo mismo: el tamano se calcula a
 * partir de cuanta gente hay y del area disponible. Cuando no entran, se pagina con flechitas.
 * Se abre al empezar a compartir pantalla, al prender la camara o al tocar el canal debajo de
 * "Voz conectada"; cerrarla no corta la llamada.
 */
export function VoiceRoom() {
  const voice = useVoice();
  const { closeRoom, isRoomOpen } = voice;
  const serverName = useServerName(voice.activeChannel?.serverId ?? null);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [selectedShare, setSelectedShare] = useState<string | null>(null);
  // Chat de texto del canal de voz, al costado (solo canales de servidor, no llamadas).
  const [isChatOpen, setIsChatOpen] = useState(false);
  const chatChannelId = voice.activeCall ? null : (voice.activeChannel?.id ?? null);
  useEffect(() => {
    if (!chatChannelId) setIsChatOpen(false);
  }, [chatChannelId]);

  const visibleShares = voice.screenShares.filter(
    (share) => !voice.closedScreenShares[share.identity],
  );
  // Preferencias: la pantalla que pedi mirar, la mia si estoy compartiendo, o una ajena.
  const currentShare =
    visibleShares.find((share) => share.identity === selectedShare) ??
    (voice.isSharingScreen ? visibleShares.find((share) => share.isLocal) : undefined) ??
    visibleShares.find((share) => !share.isLocal) ??
    visibleShares[0];

  // "Ver pantalla" desde la lista de participantes tambien la pone al frente.
  useEffect(() => {
    if (voice.screenFocus) setSelectedShare(voice.screenFocus.identity);
  }, [voice.screenFocus]);

  // Escape cierra la sala (la llamada sigue). Si hay un video en pantalla completa, el
  // navegador consume primero ese Escape y no cerramos la sala sin querer.
  useEffect(() => {
    if (!isRoomOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Un diálogo abierto (p. ej. desde el chat) consume su propio Escape.
      if (
        event.key === 'Escape' &&
        !document.fullscreenElement &&
        !document.querySelector('dialog[open]')
      )
        closeRoom();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isRoomOpen, closeRoom]);

  // La sala tapa toda la app: que el body no scrollee por detras mientras esta abierta.
  useEffect(() => {
    if (!isRoomOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isRoomOpen]);

  if (!isRoomOpen || !voice.activeChannel) return null;

  const connected = voice.status === 'connected';
  const participants = orderParticipants(voice.callParticipants);
  const participantCount = Math.max(participants.length, connected ? 1 : 0);
  const subtitle = [
    voice.activeCall
      ? voice.activeCall.phase === 'ringing'
        ? 'Llamando…'
        : 'Llamada privada'
      : null,
    serverName,
    participantCount > 0
      ? `${participantCount} ${participantCount === 1 ? 'participante' : 'participantes'}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const warnings = [voice.micError, voice.cameraError, voice.screenError].filter(Boolean);
  const hiddenShares = voice.screenShares.filter(
    (share) => voice.closedScreenShares[share.identity],
  );
  const channelName = voice.activeChannel.name;

  return (
    <section
      aria-label="Sala de voz"
      className="fixed inset-0 z-50 flex animate-panel-in flex-col bg-surface-base text-fg"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-surface-sunken px-3 py-3 sm:px-5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-success-500/15 text-success-400">
          <Icon name="volume" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-bold sm:text-base">{channelName}</h2>
            {connected && !voice.activeCall && (
              <span className="shrink-0 rounded bg-danger-500 px-1.5 py-0.5 text-[9px] font-black">
                EN VIVO
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-fg-subtle sm:text-xs">{subtitle}</p>
        </div>
        {chatChannelId && voice.activeChannel?.serverId && (
          <button
            aria-label={isChatOpen ? 'Cerrar el chat del canal' : 'Abrir el chat del canal'}
            aria-pressed={isChatOpen}
            className={cx(
              'grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
              isChatOpen
                ? 'bg-primary-500/20 text-primary-200'
                : 'bg-white/5 text-fg-muted hover:bg-white/10 hover:text-fg',
            )}
            onClick={() => setIsChatOpen((current) => !current)}
            title="Chat de texto del canal"
            type="button"
          >
            <Icon name="message" />
          </button>
        )}
        <button
          aria-label="Cerrar sala de voz"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-fg-muted transition-colors hover:bg-white/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          onClick={voice.closeRoom}
          title="Volver a la app (la llamada sigue)"
          type="button"
        >
          <Icon name="x" />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {(voice.error || warnings.length > 0) && (
            <div className="shrink-0 space-y-1 px-3 pt-2 sm:px-5">
              {voice.error && (
                <p
                  className="rounded-lg bg-danger-500/10 px-3 py-2 text-xs text-danger-300"
                  role="alert"
                >
                  {voice.error}
                </p>
              )}
              {warnings.map((warning) => (
                <p className="text-[11px] text-warning-300" key={warning} role="status">
                  {warning}
                </p>
              ))}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:gap-4 sm:p-4 lg:p-5">
            {currentShare ? (
              <ScreenShareLayout
                liveMuted={voice.liveMuted}
                onSelect={setSelectedShare}
                pageSize={isDesktop ? 5 : 3}
                participants={participants}
                share={currentShare}
                speaking={voice.speaking}
                visibleShares={visibleShares}
              />
            ) : (
              <ParticipantGrid
                liveMuted={voice.liveMuted}
                pageSize={isDesktop ? 9 : 4}
                participants={participants}
                speaking={voice.speaking}
              />
            )}
          </div>

          {!currentShare && hiddenShares.length > 0 && (
            <div className="flex shrink-0 justify-center pb-1">
              <button
                className="flex items-center gap-2 rounded-full border border-white/10 bg-surface-sunken px-3 py-1.5 text-xs font-semibold text-fg-muted transition-colors hover:text-fg"
                onClick={() => voice.watchScreenShare(hiddenShares[0].identity)}
                type="button"
              >
                <ScreenShareIcon size={14} />
                Volver a ver la pantalla compartida
              </button>
            </div>
          )}

          <footer className="flex shrink-0 justify-center px-3 pt-2 pb-3 sm:pb-5">
            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-surface-sunken/90 p-2 shadow-2xl backdrop-blur-xl">
              <RoomControl
                active={voice.isMuted ? 'danger' : undefined}
                disabled={!connected || !voice.canPublish}
                label={voice.isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                onClick={() => void voice.toggleMute()}
                pressed={voice.isMuted}
              >
                <MicIcon size={20} slashed={voice.isMuted} />
              </RoomControl>
              <RoomControl
                active={voice.isCameraOn ? 'primary' : undefined}
                disabled={!connected || !voice.canPublish}
                label={voice.isCameraOn ? 'Apagar cámara' : 'Encender cámara'}
                onClick={() => void voice.toggleCamera()}
                pressed={voice.isCameraOn}
              >
                <CameraIcon size={20} slashed={!voice.isCameraOn} />
              </RoomControl>
              {voice.canShareScreen && (
                <RoomControl
                  active={voice.isSharingScreen ? 'primary' : undefined}
                  disabled={!connected || !voice.canPublish}
                  label={
                    voice.isSharingScreen ? 'Dejar de compartir pantalla' : 'Compartir pantalla'
                  }
                  onClick={() => void voice.toggleScreenShare()}
                  pressed={voice.isSharingScreen}
                >
                  <ScreenShareIcon size={20} slashed={voice.isSharingScreen} />
                </RoomControl>
              )}
              <span aria-hidden="true" className="mx-0.5 h-8 w-px bg-white/10" />
              <button
                aria-label="Salir del canal de voz"
                className="flex h-12 items-center gap-2 rounded-xl bg-danger-500 px-3 text-sm font-bold text-white transition-colors hover:bg-danger-400 focus-visible:outline-2 focus-visible:outline-primary-300 sm:px-4"
                onClick={() => void voice.leave()}
                title="Salir del canal de voz"
                type="button"
              >
                <HangUpIcon size={20} />
                <span className="hidden sm:inline">Finalizar</span>
              </button>
            </div>
          </footer>
        </div>
        {isChatOpen && chatChannelId && voice.activeChannel.serverId && (
          <VoiceChatPanel
            channelId={chatChannelId}
            channelName={channelName}
            onClose={() => setIsChatOpen(false)}
            serverId={voice.activeChannel.serverId}
            serverName={serverName ?? undefined}
          />
        )}
      </div>
    </section>
  );
}

/** Yo al final, como en Discord: primero la gente y despues mi propia tarjeta. */
function orderParticipants(participants: CallParticipant[]): CallParticipant[] {
  return [...participants].sort((a, b) => Number(a.isLocal) - Number(b.isLocal));
}

interface ParticipantGridProps {
  participants: CallParticipant[];
  speaking: Record<string, boolean>;
  liveMuted: Record<string, boolean>;
  pageSize: number;
}

/**
 * Cuadricula de la sala. Todas las tarjetas miden lo mismo: el tamano se calcula una vez
 * segun la cantidad de gente y el area disponible (nunca con celdas 1fr que estiren a unos
 * mas que a otros). Si son mas que una pagina, se navega con las flechitas de los costados.
 */
function ParticipantGrid({ participants, speaking, liveMuted, pageSize }: ParticipantGridProps) {
  const { locallyMuted, toggleLocalMute, localVolumes, setLocalVolume } = useVoice();
  const paged = usePagedList(participants, pageSize);
  const { ref: areaRef, size } = useMeasuredArea();

  if (participants.length === 0) {
    return (
      <div className="grid flex-1 place-items-center rounded-2xl border border-white/10 bg-surface-sunken text-sm text-fg-subtle">
        Conectando con la sala…
      </div>
    );
  }

  // El tamano de las tarjetas se calcula una sola vez para toda la grilla (no por pagina):
  // asi la ultima pagina no agranda a quien quedo solo. Depende de cuanta gente hay.
  const layoutCount = Math.max(1, Math.min(pageSize, participants.length));
  const layoutShape = gridShape(layoutCount);
  const placementShape = gridShape(paged.visible.length);
  const tile = fitGridTile(size, layoutShape, layoutCount);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        ref={areaRef}
      >
        <div
          className="grid gap-3"
          data-page={paged.page + 1}
          data-voice-grid=""
          style={{
            gridTemplateColumns: `repeat(${placementShape.columns}, ${tile.width}px)`,
            gridAutoRows: `${tile.height}px`,
          }}
        >
          {paged.visible.map((participant) => {
            const muted = liveMuted[participant.identity] === true;
            return (
              <RoomParticipantTile
                key={participant.identity}
                muted={muted}
                participant={participant}
                speaking={!muted && speaking[participant.identity] === true}
                locallyMuted={locallyMuted[participant.identity] === true}
                onToggleLocalMute={() => toggleLocalMute(participant.identity)}
                volume={localVolumes[participant.identity]}
                onVolumeChange={(next) => setLocalVolume(participant.identity, next)}
              />
            );
          })}
        </div>
      </div>

      {paged.pageCount > 1 && (
        <>
          <button
            aria-label="Página anterior de participantes"
            className={sideArrow}
            disabled={paged.page === 0}
            onClick={paged.previous}
            title="Participantes anteriores"
            type="button"
          >
            <ChevronIcon direction="left" />
          </button>
          <button
            aria-label="Página siguiente de participantes"
            className={cx(sideArrow, 'right-2')}
            disabled={paged.page === paged.pageCount - 1}
            onClick={paged.next}
            title="Participantes siguientes"
            type="button"
          >
            <ChevronIcon direction="right" />
          </button>
          <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-surface-sunken/85 px-2.5 py-1 text-[10px] font-semibold text-fg-muted shadow-lg backdrop-blur">
            {paged.page + 1} de {paged.pageCount}
          </span>
        </>
      )}
    </div>
  );
}

interface ScreenShareLayoutProps {
  share: ScreenShare;
  visibleShares: ScreenShare[];
  onSelect: (identity: string) => void;
  participants: CallParticipant[];
  speaking: Record<string, boolean>;
  liveMuted: Record<string, boolean>;
  pageSize: number;
}

/**
 * Pantalla compartida arriba y participantes abajo, separados por una barra que se puede
 * arrastrar (o mover con las flechas del teclado) para darle mas espacio al video o a la fila.
 */
function ScreenShareLayout({
  share,
  visibleShares,
  onSelect,
  participants,
  speaking,
  liveMuted,
  pageSize,
}: ScreenShareLayoutProps) {
  const { ref: areaRef, size } = useMeasuredArea();
  const [requestedRailHeight, setRequestedRailHeight] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768
      ? MOBILE_RAIL_HEIGHT
      : DEFAULT_RAIL_HEIGHT,
  );
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const fallbackHeight =
    typeof window === 'undefined' ? 600 : Math.max(320, window.innerHeight * 0.6);
  const availableHeight = size.height || fallbackHeight;
  const maxRailHeight = Math.max(
    MIN_RAIL_HEIGHT,
    Math.floor(availableHeight - MIN_VIDEO_HEIGHT - RESIZER_HEIGHT),
  );
  const railHeight = Math.min(maxRailHeight, Math.max(MIN_RAIL_HEIGHT, requestedRailHeight));

  const resize = (value: number) =>
    setRequestedRailHeight(Math.min(maxRailHeight, Math.max(MIN_RAIL_HEIGHT, value)));

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { startY: event.clientY, startHeight: railHeight };
  };

  const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    // Arrastrar hacia arriba agranda la fila de participantes (y achica el video).
    const delta = dragRef.current.startY - event.clientY;
    resize(dragRef.current.startHeight + delta);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      resize(railHeight + RESIZE_STEP);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      resize(railHeight - RESIZE_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      resize(MIN_RAIL_HEIGHT);
    } else if (event.key === 'End') {
      event.preventDefault();
      resize(maxRailHeight);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" ref={areaRef}>
      <ScreenSharePanel onSelect={onSelect} share={share} visibleShares={visibleShares} />
      <div
        aria-label="Ajustar el tamaño de la pantalla compartida"
        aria-orientation="horizontal"
        aria-valuemax={maxRailHeight}
        aria-valuemin={MIN_RAIL_HEIGHT}
        aria-valuenow={railHeight}
        className="group flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center focus-visible:outline-none"
        onKeyDown={onKeyDown}
        onPointerCancel={endDrag}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        role="separator"
        tabIndex={0}
        title="Arrastrá para cambiar el tamaño del video"
      >
        <span className="h-1 w-16 rounded-full bg-white/15 transition-colors group-hover:bg-white/40 group-focus-visible:bg-primary-300" />
      </div>
      <ParticipantRail
        height={railHeight}
        liveMuted={liveMuted}
        pageSize={pageSize}
        participants={participants}
        speaking={speaking}
      />
    </div>
  );
}

interface ParticipantRailProps {
  participants: CallParticipant[];
  speaking: Record<string, boolean>;
  liveMuted: Record<string, boolean>;
  pageSize: number;
  height: number;
}

/** Fila horizontal debajo de la pantalla compartida: la gente, sin scroll. */
function ParticipantRail({
  participants,
  speaking,
  liveMuted,
  pageSize,
  height,
}: ParticipantRailProps) {
  const { locallyMuted, toggleLocalMute, localVolumes, setLocalVolume } = useVoice();
  const paged = usePagedList(participants, pageSize);
  const { ref: areaRef, size } = useMeasuredArea();
  // El ancho se calcula con la cantidad de tarjetas de la primera pagina: todas las paginas
  // mantienen el mismo tamano, incluso si la ultima queda con una sola persona.
  const columns = Math.max(1, Math.min(pageSize, participants.length));
  const tileWidth = fitRailTile(size, columns);
  const tileHeight = Math.max(48, Math.floor(tileWidth / TILE_ASPECT));

  return (
    <aside
      aria-label="Participantes de la sala"
      className="flex w-full shrink-0 flex-col gap-1.5"
      style={{ height: `${height}px` }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold tracking-wide text-fg-muted uppercase">
          Participantes
        </h3>
        <RoomPager
          label="Páginas de participantes"
          onChange={paged.goTo}
          page={paged.page}
          pageCount={paged.pageCount}
        />
      </div>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center gap-2" ref={areaRef}>
        {paged.visible.map((participant) => {
          const muted = liveMuted[participant.identity] === true;
          return (
            <RoomParticipantTile
              compact
              key={participant.identity}
              muted={muted}
              participant={participant}
              speaking={!muted && speaking[participant.identity] === true}
              locallyMuted={locallyMuted[participant.identity] === true}
              onToggleLocalMute={() => toggleLocalMute(participant.identity)}
              volume={localVolumes[participant.identity]}
              onVolumeChange={(next) => setLocalVolume(participant.identity, next)}
              style={{ width: `${tileWidth}px`, height: `${tileHeight}px`, flex: '0 0 auto' }}
            />
          );
        })}
      </div>
    </aside>
  );
}

interface ScreenSharePanelProps {
  share: ScreenShare;
  visibleShares: ScreenShare[];
  onSelect: (identity: string) => void;
}

/** La pantalla compartida grande, con selector si hay varias y boton de pantalla completa. */
function ScreenSharePanel({ share, visibleShares, onSelect }: ScreenSharePanelProps) {
  const videoBoxRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(videoBoxRef);
  const fullscreenLabel = fullscreen.isFullscreen
    ? 'Salir de pantalla completa'
    : 'Pantalla completa';
  const title = share.isLocal
    ? 'Estás compartiendo tu pantalla'
    : `${share.name} está compartiendo su pantalla`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-sunken shadow-2xl">
      {visibleShares.length > 1 && (
        <div
          aria-label="Elegir pantalla"
          className="flex shrink-0 flex-wrap gap-1 border-b border-white/10 bg-surface-sunken/80 p-2"
          role="group"
        >
          {visibleShares.map((option) => (
            <button
              aria-pressed={option.identity === share.identity}
              className="rounded-lg px-2.5 py-1 text-xs text-fg-muted transition-colors hover:bg-white/5 hover:text-fg aria-pressed:bg-primary-500/15 aria-pressed:text-primary-200"
              key={option.identity}
              onClick={() => onSelect(option.identity)}
              type="button"
            >
              {option.isLocal ? 'Tu pantalla' : option.name}
            </button>
          ))}
        </div>
      )}

      <div className="relative min-h-0 flex-1 bg-black" ref={videoBoxRef}>
        <RoomScreenVideo label={title} share={share} />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
          <span className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-surface-sunken/85 px-2.5 py-1.5 text-xs font-semibold shadow-lg backdrop-blur">
            <ScreenShareIcon size={15} />
            <span className="truncate">{title}</span>
          </span>
          <button
            aria-label={fullscreenLabel}
            className="pointer-events-auto grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-surface-sunken/85 text-fg-muted shadow-lg backdrop-blur transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
            onClick={fullscreen.toggle}
            title={fullscreenLabel}
            type="button"
          >
            {fullscreen.isFullscreen ? <CompressIcon /> : <ExpandIcon />}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RoomControlProps {
  label: string;
  pressed: boolean;
  disabled: boolean;
  active?: 'danger' | 'primary';
  onClick: () => void;
  children: ReactNode;
}

function RoomControl({ label, pressed, disabled, active, onClick, children }: RoomControlProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={pressed}
      className={cx(
        'grid h-12 w-12 place-items-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:opacity-40',
        active === 'danger'
          ? 'bg-danger-500 text-white hover:bg-danger-400'
          : active === 'primary'
            ? 'bg-primary-500 text-white hover:bg-primary-400'
            : 'bg-white/5 text-fg-muted hover:bg-white/10 hover:text-fg',
      )}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

interface Paged<T> {
  visible: T[];
  page: number;
  pageCount: number;
  previous: () => void;
  next: () => void;
  goTo: (page: number) => void;
}

/** Pagina una lista sin dejar que la pagina quede fuera de rango si cambia la cantidad. */
function usePagedList<T>(items: T[], pageSize: number): Paged<T> {
  const [requestedPage, setRequestedPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const start = page * pageSize;

  // Si la pagina en la que estabamos dejo de existir (se fueron participantes), volver a
  // una valida para no quedar "recordando" una pagina que ya no esta.
  useEffect(() => {
    if (requestedPage > pageCount - 1) setRequestedPage(pageCount - 1);
  }, [requestedPage, pageCount]);

  return {
    visible: items.slice(start, start + pageSize),
    page,
    pageCount,
    previous: () => setRequestedPage(Math.max(0, page - 1)),
    next: () => setRequestedPage(Math.min(pageCount - 1, page + 1)),
    goTo: (nextPage: number) => setRequestedPage(Math.min(Math.max(0, nextPage), pageCount - 1)),
  };
}

/** Columnas y filas para que N tarjetas ocupen el area sin scroll (y sin celdas de mas). */
function gridShape(count: number): { columns: number; rows: number } {
  if (count <= 1) return { columns: 1, rows: 1 };
  if (count === 2) return { columns: 2, rows: 1 };
  if (count <= 4) return { columns: 2, rows: 2 };
  if (count <= 6) return { columns: 3, rows: 2 };
  return { columns: 3, rows: 3 };
}

interface AreaSize {
  width: number;
  height: number;
}

const TILE_ASPECT = 16 / 9;
const GRID_GAP = 12;
const RAIL_GAP = 8;
/** La fila de abajo no estira las tarjetas sin limite en pantallas anchas. */
const RAIL_MAX_TILE_WIDTH = 320;

/** Alto inicial de la fila de participantes y limites al redimensionar la pantalla compartida. */
const DEFAULT_RAIL_HEIGHT = 176;
const MOBILE_RAIL_HEIGHT = 96;
const MIN_RAIL_HEIGHT = 96;
const MIN_VIDEO_HEIGHT = 180;
const RESIZER_HEIGHT = 12;
const RESIZE_STEP = 24;

/** Ancho maximo de cada tarjeta segun cuanta gente hay: no se estiran en pantallas grandes. */
const MAX_TILE_WIDTH: Record<number, number> = {
  1: 720,
  2: 640,
  3: 560,
  4: 560,
  5: 520,
  6: 520,
  7: 480,
  8: 480,
  9: 440,
};

/**
 * Mide el area disponible para la grilla. Se recalcula al cambiar la ventana o el layout
 * (abrir/cerrar la columna, rotar el telefono), no en cada render.
 */
function useMeasuredArea() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<AreaSize>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setSize((previous) =>
        previous.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, size };
}

/**
 * Tamano fijo de cada tarjeta de la grilla: entra en el area disponible y no supera el
 * maximo de su cantidad de gente. Todas las tarjetas de la misma grilla miden igual.
 */
function fitGridTile(
  size: AreaSize,
  shape: { columns: number; rows: number },
  count: number,
): { width: number; height: number } {
  const fallbackWidth =
    typeof window === 'undefined' ? 1024 : Math.max(320, window.innerWidth - 80);
  const fallbackHeight =
    typeof window === 'undefined' ? 540 : Math.max(240, window.innerHeight * 0.55);
  const availableWidth = size.width || fallbackWidth;
  const availableHeight = size.height || fallbackHeight;
  const byWidth = (availableWidth - (shape.columns - 1) * GRID_GAP) / shape.columns;
  const byHeight = ((availableHeight - (shape.rows - 1) * GRID_GAP) / shape.rows) * TILE_ASPECT;
  const maxWidth = MAX_TILE_WIDTH[Math.min(count, 9)] ?? 440;
  const width = Math.max(96, Math.floor(Math.min(byWidth, byHeight, maxWidth)));
  return { width, height: Math.floor(width / TILE_ASPECT) };
}

/** Ancho fijo de cada tarjeta de la fila (pantalla compartida), con el mismo criterio que la grilla. */
function fitRailTile(size: AreaSize, columns: number): number {
  const fallbackWidth =
    typeof window === 'undefined' ? 1024 : Math.max(320, window.innerWidth - 80);
  const fallbackHeight = 180;
  const availableWidth = size.width || fallbackWidth;
  const availableHeight = size.height || fallbackHeight;
  const byWidth = (availableWidth - (columns - 1) * RAIL_GAP) / columns;
  const byHeight = availableHeight * TILE_ASPECT;
  return Math.max(88, Math.floor(Math.min(RAIL_MAX_TILE_WIDTH, byWidth, byHeight)));
}

interface RoomPagerProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  label: string;
}

function RoomPager({ page, pageCount, onChange, label }: RoomPagerProps) {
  if (pageCount <= 1) return null;

  return (
    <div
      aria-label={label}
      className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-surface-panel/80 p-0.5"
      role="group"
    >
      <button
        aria-label="Página anterior"
        className={pagerButton}
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
        type="button"
      >
        <ChevronIcon direction="left" />
      </button>
      <span className="min-w-8 text-center text-[10px] font-semibold text-fg-muted tabular-nums">
        {page + 1}/{pageCount}
      </span>
      <button
        aria-label="Página siguiente"
        className={pagerButton}
        disabled={page === pageCount - 1}
        onClick={() => onChange(page + 1)}
        type="button"
      >
        <ChevronIcon direction="right" />
      </button>
    </div>
  );
}

const sideArrow =
  'absolute top-1/2 left-2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-surface-sunken/85 text-fg shadow-xl backdrop-blur transition-colors hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:opacity-30';

const pagerButton =
  'grid h-6 w-6 place-items-center rounded-md text-fg-muted transition-colors hover:bg-white/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-30';

type ChevronDirection = 'left' | 'right' | 'up' | 'down';

const chevronPaths: Record<ChevronDirection, string> = {
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  up: 'm18 15-6-6-6 6',
  down: 'm6 9 6 6 6-6',
};

function ChevronIcon({ direction, size = 16 }: { direction: ChevronDirection; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width={size}
    >
      <path d={chevronPaths[direction]} />
    </svg>
  );
}
