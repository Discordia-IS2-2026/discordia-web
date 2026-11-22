import { formatFileSize, isImageAttachment } from '@discordia/core';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/** Lo mínimo para mostrar un adjunto: uno ya enviado (url) o uno subiéndose (vista previa). */
export interface DisplayAttachment {
  key: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** URL pública (enviado) o vista previa local (pendiente); sin URL, solo la tarjeta. */
  url?: string;
}

interface MessageAttachmentsProps {
  attachments: DisplayAttachment[];
  /** Pendiente de envío: sin links (el archivo todavía no está subido). */
  pending?: boolean;
  className?: string;
}

/** Adjuntos de un mensaje: imágenes en línea y el resto como tarjeta descargable. */
export function MessageAttachments({
  attachments,
  pending = false,
  className,
}: MessageAttachmentsProps) {
  if (attachments.length === 0) return null;
  return (
    <ul aria-label="Adjuntos" className={cx('mt-1.5 flex flex-wrap gap-2', className)}>
      {attachments.map((item) => (
        <li className="max-w-full" key={item.key}>
          {isImageAttachment(item.contentType) && item.url ? (
            pending ? (
              <img
                alt={item.name}
                className="max-h-72 max-w-full rounded-xl object-contain sm:max-w-sm"
                src={item.url}
              />
            ) : (
              <a
                aria-label={`Abrir ${item.name}`}
                className="block focus-visible:outline-2 focus-visible:outline-primary-300"
                href={item.url}
                rel="noopener noreferrer"
                target="_blank"
              >
                <img
                  alt={item.name}
                  className="max-h-72 max-w-full rounded-xl object-contain sm:max-w-sm"
                  loading="lazy"
                  src={item.url}
                />
              </a>
            )
          ) : (
            <div className="flex w-72 max-w-full items-center gap-3 rounded-xl bg-field p-3 shadow-inner">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-header text-fg-subtle">
                <Icon name="file" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg" title={item.name}>
                  {item.name}
                </span>
                <span className="block text-xs text-fg-faint">
                  {formatFileSize(item.sizeBytes)}
                </span>
              </span>
              {!pending && item.url && (
                <a
                  aria-label={`Descargar ${item.name}`}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
                  download={item.name}
                  href={item.url}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <Icon name="download" size={18} />
                </a>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
