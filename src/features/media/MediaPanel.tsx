import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { formatFileSize, useServerMedia, useUserProfiles } from '@discordia/core';
import type { Channel, ServerMediaItem, ServerMediaKind } from '@discordia/core';

import { DownloadLink } from '../chat/AttachmentDownload';
import { ImageViewer } from '../chat/ImageViewer';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { MEDIA_TABS } from './mediaTabs';

interface MediaPanelProps {
  serverId: string;
  channels: Channel[];
  kind: ServerMediaKind;
  onKindChange: (kind: ServerMediaKind) => void;
  /** Panel desplegable en pantallas chicas. */
  overlay?: boolean;
}

const itemKey = (item: ServerMediaItem) => `${item.messageId}:${item.attachment.url}`;

/**
 * Galería multimedia del servidor, a la derecha del chat (como la búsqueda): las
 * imágenes, videos y archivos que se mandaron en los canales que el usuario puede
 * ver. Los GIFs no aparecen. Los videos no se precargan: se reproducen al abrirlos.
 */
export function MediaPanel({
  serverId,
  channels,
  kind,
  onKindChange,
  overlay = false,
}: MediaPanelProps) {
  const { pathname } = useLocation();
  const media = useServerMedia(serverId, kind);
  const profiles = useUserProfiles([...new Set(media.items.map((item) => item.authorId))]);
  const [viewing, setViewing] = useState<ServerMediaItem | null>(null);
  const tab = MEDIA_TABS.find((candidate) => candidate.kind === kind)!;

  const authorName = (id: string) => profiles[id]?.name?.trim() || 'Usuario desconocido';
  const channelName = (id: string) =>
    channels.find((channel) => channel.id === id)?.name ?? 'canal';
  const messageUrl = (item: ServerMediaItem) =>
    `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(item.channelId)}?messageId=${encodeURIComponent(item.messageId)}`;
  const date = (item: ServerMediaItem) => new Date(item.createdAt).toLocaleDateString();

  const meta = (item: ServerMediaItem) => (
    <span className="block truncate text-[11px] text-fg-faint">
      {authorName(item.authorId)} · #{channelName(item.channelId)} ·{' '}
      <time dateTime={item.createdAt}>{date(item)}</time>
    </span>
  );
  const goToMessage = (item: ServerMediaItem) => (
    <Link
      aria-label={`Ver el mensaje de ${item.attachment.name}`}
      className="shrink-0 text-xs font-semibold text-primary-300 hover:underline focus-visible:outline-2 focus-visible:outline-primary-300"
      to={messageUrl(item)}
    >
      Ver mensaje
    </Link>
  );

  return (
    <aside
      aria-label="Archivos multimedia del servidor"
      className={cx(
        'flex w-full max-w-[var(--spacing-search-panel)] shrink-0 flex-col border-l border-white/10 bg-surface-panel',
        overlay
          ? 'absolute inset-y-0 right-0 z-30 animate-drawer-right shadow-2xl'
          : 'w-search-panel',
      )}
    >
      {viewing && kind === 'image' && (
        <ImageViewer
          name={viewing.attachment.name}
          onClose={() => setViewing(null)}
          sender={{
            id: viewing.authorId,
            name: authorName(viewing.authorId),
            avatarUrl: profiles[viewing.authorId]?.avatar_url,
            sentAt: viewing.createdAt,
          }}
          url={viewing.attachment.url}
        />
      )}
      {viewing && kind === 'video' && (
        <Modal label={viewing.attachment.name} onClose={() => setViewing(null)} variant="lightbox">
          <div
            className="flex h-full flex-col"
            onClick={(event) => {
              if (event.target === event.currentTarget) setViewing(null);
            }}
          >
            <div className="flex items-center gap-3 p-4">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {viewing.attachment.name}
              </span>
              <DownloadLink name={viewing.attachment.name} url={viewing.attachment.url} />
              <button
                aria-label="Cerrar"
                className="grid h-8 w-8 place-items-center rounded-lg text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
                data-autofocus=""
                onClick={() => setViewing(null)}
                type="button"
              >
                <Icon name="x" />
              </button>
            </div>
            <div
              className="flex min-h-0 flex-1 items-center justify-center p-4 pt-0"
              onClick={(event) => {
                if (event.target === event.currentTarget) setViewing(null);
              }}
            >
              <video
                aria-label={viewing.attachment.name}
                autoPlay
                className="max-h-full max-w-full rounded-xl bg-black"
                controls
                src={viewing.attachment.url}
              />
            </div>
          </div>
        </Modal>
      )}

      <div className="flex h-header shrink-0 items-center justify-between border-b border-white/5 px-4">
        <div>
          <p className="font-bold">Archivos multimedia</p>
          <p className="text-xs text-fg-subtle" role="status">
            {media.loading && media.items.length === 0
              ? 'Cargando…'
              : `${media.items.length}${media.nextCursor ? '+' : ''} ${tab.label.toLowerCase()}`}
          </p>
        </div>
        <Link
          aria-label="Cerrar archivos multimedia"
          className="text-fg-muted transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          to={pathname}
        >
          <Icon name="x" />
        </Link>
      </div>

      <div
        aria-label="Tipo de contenido"
        className="flex shrink-0 gap-1 border-b border-white/5 px-3 py-2"
        role="tablist"
      >
        {MEDIA_TABS.map((candidate) => (
          <button
            aria-controls="media-panel-content"
            aria-selected={candidate.kind === kind}
            className={cx(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold transition-colors',
              candidate.kind === kind
                ? 'bg-white/10 text-fg'
                : 'text-fg-muted hover:bg-white/5 hover:text-fg',
            )}
            key={candidate.kind}
            onClick={() => onKindChange(candidate.kind)}
            role="tab"
            type="button"
          >
            <Icon name={candidate.icon} size={16} />
            {candidate.label}
          </button>
        ))}
      </div>

      <div
        aria-label={tab.label}
        className="min-h-0 flex-1 overflow-y-auto p-4"
        id="media-panel-content"
        role="tabpanel"
      >
        {media.loading && media.items.length === 0 && (
          <p className="flex items-center gap-2 py-6 text-sm text-fg-subtle">
            <Spinner /> Cargando {tab.label.toLowerCase()}…
          </p>
        )}
        {media.error && (
          <div className="mb-3 rounded-xl bg-danger-500/10 p-3 text-sm text-danger-300" role="alert">
            {media.error}{' '}
            <button
              className="font-semibold underline"
              onClick={() => void media.retry()}
              type="button"
            >
              Reintentar
            </button>
          </div>
        )}
        {media.loaded && !media.loading && !media.error && media.items.length === 0 && (
          <EmptyState
            description="Cuando alguien los mande en un canal que puedas ver, van a aparecer acá."
            icon={tab.icon}
            title={tab.empty}
          />
        )}

        {kind === 'image' && media.items.length > 0 && (
          <ul aria-label="Imágenes" className="grid grid-cols-3 gap-1.5">
            {media.items.map((item) => (
              <li key={itemKey(item)}>
                <button
                  aria-label={`Ver ${item.attachment.name}, de ${authorName(item.authorId)}`}
                  className="block aspect-square w-full cursor-zoom-in overflow-hidden rounded-lg bg-field focus-visible:outline-2 focus-visible:outline-primary-300"
                  onClick={() => setViewing(item)}
                  title={`${item.attachment.name} · ${authorName(item.authorId)} · ${date(item)}`}
                  type="button"
                >
                  <img
                    alt=""
                    className="h-full w-full object-cover transition-transform hover:scale-105"
                    loading="lazy"
                    src={item.attachment.url}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}

        {kind === 'video' && media.items.length > 0 && (
          <ul aria-label="Videos" className="space-y-2">
            {media.items.map((item) => (
              <li
                className="flex items-center gap-3 rounded-xl border border-white/5 bg-surface-header p-2"
                key={itemKey(item)}
              >
                {/* Sin <video> en la lista: nada se baja hasta que se abre. */}
                <button
                  aria-label={`Reproducir ${item.attachment.name}`}
                  className="grid h-14 w-20 shrink-0 place-items-center rounded-lg bg-black/60 text-fg transition hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-primary-300"
                  onClick={() => setViewing(item)}
                  type="button"
                >
                  <Icon name="play" />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg" title={item.attachment.name}>
                    {item.attachment.name}
                  </span>
                  <span className="block text-xs text-fg-faint">
                    {formatFileSize(item.attachment.sizeBytes)}
                  </span>
                  {meta(item)}
                </span>
                <span className="flex flex-col items-end gap-1">
                  <DownloadLink name={item.attachment.name} url={item.attachment.url} />
                  {goToMessage(item)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {kind === 'file' && media.items.length > 0 && (
          <ul aria-label="Archivos" className="space-y-2">
            {media.items.map((item) => (
              <li
                className="flex items-center gap-3 rounded-xl border border-white/5 bg-surface-header p-3"
                key={itemKey(item)}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-field text-fg-subtle">
                  <Icon name="file" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg" title={item.attachment.name}>
                    {item.attachment.name}
                  </span>
                  <span className="block text-xs text-fg-faint">
                    {formatFileSize(item.attachment.sizeBytes)}
                  </span>
                  {meta(item)}
                </span>
                <span className="flex flex-col items-end gap-1">
                  <DownloadLink name={item.attachment.name} url={item.attachment.url} />
                  {goToMessage(item)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {media.nextCursor && (
          <div className="mt-4 flex justify-center">
            <Button
              loading={media.loading}
              onClick={() => void media.loadMore()}
              size="sm"
              variant="secondary"
            >
              Cargar más
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
