import { useState } from 'react';

import { formatFileSize, isImageAttachment, isVideoAttachment } from '@discordia/core';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { DownloadLink } from './AttachmentDownload';
import { ImageViewer } from './ImageViewer';
import type { AttachmentSender } from './ImageViewer';

/** Lo mínimo para mostrar un adjunto: uno ya enviado (url) o uno subiéndose (vista previa). */
export interface DisplayAttachment {
  key: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** URL pública (enviado) o vista previa local (pendiente); sin URL, solo la tarjeta. */
  url?: string;
}

/** Nombre y tamaño del archivo, para la tarjeta y el pie del video. */
function FileLabel({ name, sizeBytes }: { name: string; sizeBytes: number }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm text-fg" title={name}>
        {name}
      </span>
      <span className="block text-xs text-fg-faint">{formatFileSize(sizeBytes)}</span>
    </span>
  );
}

interface MessageAttachmentsProps {
  attachments: DisplayAttachment[];
  /** Pendiente de envío: sin links (el archivo todavía no está subido). */
  pending?: boolean;
  /** Autor del mensaje, para el visor de imágenes. */
  sender?: AttachmentSender;
  className?: string;
}

/** Adjuntos de un mensaje: imágenes en línea y el resto como tarjeta descargable. */
export function MessageAttachments({
  attachments,
  pending = false,
  sender,
  className,
}: MessageAttachmentsProps) {
  const [viewing, setViewing] = useState<DisplayAttachment | null>(null);
  if (attachments.length === 0) return null;
  return (
    <>
      {viewing?.url && (
        <ImageViewer
          name={viewing.name}
          onClose={() => setViewing(null)}
          sender={sender}
          url={viewing.url}
        />
      )}
      <ul aria-label="Adjuntos" className={cx('mt-1.5 flex flex-wrap gap-2', className)}>
        {attachments.map((item) => (
          <li className="max-w-full" key={item.key}>
            {isVideoAttachment(item.contentType) && item.url && !pending ? (
              // preload="metadata": muestra la duración y el primer cuadro sin bajar todo el
              // video; MinIO responde Range, así se puede adelantar sin descargarlo entero.
              <div className="w-full max-w-sm overflow-hidden rounded-xl bg-field shadow-inner">
                <video
                  aria-label={item.name}
                  className="block max-h-72 w-full bg-black"
                  controls
                  preload="metadata"
                  src={item.url}
                />
                <div className="flex items-center gap-2 px-3 py-2">
                  <FileLabel name={item.name} sizeBytes={item.sizeBytes} />
                  <DownloadLink name={item.name} url={item.url} />
                </div>
              </div>
            ) : isImageAttachment(item.contentType) && item.url ? (
              pending ? (
                <img
                  alt={item.name}
                  className="max-h-72 max-w-full rounded-xl object-contain sm:max-w-sm"
                  src={item.url}
                />
              ) : (
                <button
                  aria-label={`Ver ${item.name}`}
                  className="block cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-primary-300"
                  onClick={() => setViewing(item)}
                  type="button"
                >
                  <img
                    alt={item.name}
                    className="max-h-72 max-w-full rounded-xl object-contain sm:max-w-sm"
                    loading="lazy"
                    src={item.url}
                  />
                </button>
              )
            ) : (
              <div className="flex w-72 max-w-full items-center gap-3 rounded-xl bg-field p-3 shadow-inner">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-header text-fg-subtle">
                  <Icon name={isVideoAttachment(item.contentType) ? 'video' : 'file'} />
                </span>
                <FileLabel name={item.name} sizeBytes={item.sizeBytes} />
                {!pending && item.url && <DownloadLink name={item.name} url={item.url} />}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
