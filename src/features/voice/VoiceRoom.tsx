import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { CallParticipant, ScreenShare } from '../../voice/VoiceContext';
import { useVoice } from '../../voice/useVoice';
import {
  CameraIcon,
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

/**
 * Sala de voz en pantalla completa, como el "stage" de Discord: la pantalla compartida
 * grande a la izquierda y la gente en una columna al costado. Sin pantallas compartidas se
 * ve solo la cuadricula de camaras/avatares.
 *
 * La cuadricula NUNCA scrollea: se reparte el alto disponible entre las filas y, cuando no
 * entran mas, se pagina con flechitas. Se abre al empezar a compartir pantalla o al tocar el
 * canal debajo de "Voz conectada"; cerrarla no corta la llamada.
 */
export function VoiceRoom() {
  const voice = useVoice();
  const { closeRoom, isRoomOpen } = voice;
  const serverName = useServerName(voice.activeChannel?.serverId ?? null);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [selectedShare, setSelectedShare] = useState<string | null>(null);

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
      if (event.key === 'Escape' && !document.fullscreenElement) closeRoom();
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
            {connected && (
              <span className="shrink-0 rounded bg-danger-500 px-1.5 py-0.5 text-[9px] font-black">
                EN VIVO
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-fg-subtle sm:text-xs">{subtitle}</p>
        </div>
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
          <>
            <ScreenSharePanel
              onSelect={setSelectedShare}
              share={currentShare}
              visibleShares={visibleShares}
            />
            <ParticipantRail
              liveMuted={voice.liveMuted}
              pageSize={isDesktop ? 5 : 3}
              participants={participants}
              speaking={voice.speaking}
            />
          </>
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
            disabled={!connected}
            label={voice.isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
            onClick={() => void voice.toggleMute()}
            pressed={voice.isMuted}
          >
            <MicIcon size={20} slashed={voice.isMuted} />
          </RoomControl>
          <RoomControl
            active={voice.isCameraOn ? 'primary' : undefined}
            disabled={!connected}
            label={voice.isCameraOn ? 'Apagar cámara' : 'Encender cámara'}
            onClick={() => void voice.toggleCamera()}
            pressed={voice.isCameraOn}
          >
            <CameraIcon size={20} slashed={!voice.isCameraOn} />
          </RoomControl>
          {voice.canShareScreen && (
            <RoomControl
              active={voice.isSharingScreen ? 'primary' : undefined}
              disabled={!connected}
              label={voice.isSharingScreen ? 'Dejar de compartir pantalla' : 'Compartir pantalla'}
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
 * Cuadricula de la sala. Se calculan filas y columnas segun cuantos hay en la pagina para
 * ocupar todo el alto disponible: nada de scroll. Si son mas que una pagina, se navega con
 * las flechitas de los costados.
 */
function ParticipantGrid({ participants, speaking, liveMuted, pageSize }: ParticipantGridProps) {
  const paged = usePagedList(participants, pageSize);

  if (participants.length === 0) {
    return (
      <div className="grid flex-1 place-items-center rounded-2xl border border-white/10 bg-surface-sunken text-sm text-fg-subtle">
        Conectando con la sala…
      </div>
    );
  }

  const shape = gridShape(paged.visible.length);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        className="grid min-h-0 flex-1 gap-2 sm:gap-3"
        data-page={paged.page + 1}
        style={{
          gridTemplateColumns: `repeat(${shape.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${shape.rows}, minmax(0, 1fr))`,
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
            />
          );
        })}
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

interface ParticipantRailProps {
  participants: CallParticipant[];
  speaking: Record<string, boolean>;
  liveMuted: Record<string, boolean>;
  pageSize: number;
}

/** Columna lateral cuando hay una pantalla compartida: la gente, sin scroll. */
function ParticipantRail({ participants, speaking, liveMuted, pageSize }: ParticipantRailProps) {
  const paged = usePagedList(participants, pageSize);

  return (
    <aside
      aria-label="Participantes de la sala"
      className="flex h-24 min-h-0 w-full shrink-0 flex-row items-stretch gap-2 lg:h-auto lg:w-[300px] lg:flex-col"
    >
      <div className="flex shrink-0 flex-col items-center justify-center gap-1 lg:flex-row lg:justify-between">
        <h3 className="hidden text-[11px] font-bold tracking-wide text-fg-muted uppercase lg:block">
          Participantes
        </h3>
        <RoomPager
          direction="vertical"
          label="Páginas de participantes"
          onChange={paged.goTo}
          page={paged.page}
          pageCount={paged.pageCount}
        />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-2 lg:flex-col lg:justify-center">
        {paged.visible.map((participant) => {
          const muted = liveMuted[participant.identity] === true;
          return (
            <RoomParticipantTile
              className="max-h-[240px] min-h-0 flex-1"
              compact
              key={participant.identity}
              muted={muted}
              participant={participant}
              speaking={!muted && speaking[participant.identity] === true}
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
            aria-label="Pantalla completa"
            className="pointer-events-auto grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-surface-sunken/85 text-fg-muted shadow-lg backdrop-blur transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
            onClick={() => void videoBoxRef.current?.requestFullscreen?.().catch(() => undefined)}
            title="Pantalla completa"
            type="button"
          >
            <ExpandIcon />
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

interface RoomPagerProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  label: string;
  direction?: 'horizontal' | 'vertical';
}

function RoomPager({ page, pageCount, onChange, label, direction = 'horizontal' }: RoomPagerProps) {
  if (pageCount <= 1) return null;
  const vertical = direction === 'vertical';

  return (
    <div
      aria-label={label}
      className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-surface-panel/80 p-0.5"
      role="group"
    >
      <button
        aria-label={vertical ? 'Participantes anteriores' : 'Página anterior'}
        className={pagerButton}
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
        type="button"
      >
        <ChevronIcon direction={vertical ? 'up' : 'left'} />
      </button>
      <span className="min-w-8 text-center text-[10px] font-semibold text-fg-muted tabular-nums">
        {page + 1}/{pageCount}
      </span>
      <button
        aria-label={vertical ? 'Participantes siguientes' : 'Página siguiente'}
        className={pagerButton}
        disabled={page === pageCount - 1}
        onClick={() => onChange(page + 1)}
        type="button"
      >
        <ChevronIcon direction={vertical ? 'down' : 'right'} />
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
