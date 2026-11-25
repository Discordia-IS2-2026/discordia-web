import { useState } from 'react';

import type { MessageEmbed } from '@discordia/core';

import { cx } from '../../ui/cx';

/** Una imagen ancha (portada) va abajo, a lo ancho; una chica, como miniatura al costado. */
const LARGE_IMAGE_MIN_WIDTH = 400;

/** Imagen de otro sitio: sin referrer, y si no carga, no deja un hueco roto. */
function EmbedImage({ className, src, alt }: { className: string; src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
      referrerPolicy="no-referrer"
      src={src}
    />
  );
}

function LinkCard({ embed, onPrimary }: { embed: MessageEmbed; onPrimary: boolean }) {
  const image = embed.image;
  const largeImage = image && (image.width ?? 0) >= LARGE_IMAGE_MIN_WIDTH;
  const label = embed.title ?? embed.siteName ?? embed.url;
  return (
    <article
      aria-label={`Vista previa: ${label}`}
      className={cx(
        'flex max-w-[432px] gap-3 rounded-lg border-l-4 px-3 py-2.5',
        onPrimary ? 'border-white/50 bg-black/15' : 'border-primary-400/60 bg-white/[0.04]',
      )}
      data-embed="link"
    >
      <div className="min-w-0 flex-1">
        {embed.siteName && (
          <p className={cx('truncate text-xs', onPrimary ? 'text-primary-100' : 'text-fg-subtle')}>
            {embed.siteName}
          </p>
        )}
        {embed.title && (
          <a
            className={cx(
              'mt-0.5 block font-semibold break-words hover:underline',
              onPrimary ? 'text-fg' : 'text-primary-300',
            )}
            href={embed.url}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {embed.title}
          </a>
        )}
        {embed.description && (
          <p
            className={cx(
              'mt-1 line-clamp-3 text-sm break-words',
              onPrimary ? 'text-primary-100' : 'text-fg-secondary',
            )}
          >
            {embed.description}
          </p>
        )}
        {image && largeImage && (
          <a
            className="mt-2 block"
            href={embed.url}
            rel="noopener noreferrer nofollow"
            tabIndex={-1}
            target="_blank"
          >
            <EmbedImage
              alt=""
              className="max-h-72 w-full rounded-md object-cover"
              src={image.url}
            />
          </a>
        )}
      </div>
      {image && !largeImage && (
        <a
          className="shrink-0"
          href={embed.url}
          rel="noopener noreferrer nofollow"
          tabIndex={-1}
          target="_blank"
        >
          <EmbedImage alt="" className="size-20 rounded-md object-cover" src={image.url} />
        </a>
      )}
    </article>
  );
}

/**
 * Vistas previas de los links del mensaje (como en Discord): una tarjeta con el
 * sitio, el título, la descripción y la imagen. Las arma el backend y llegan un
 * momento después del mensaje.
 */
export function MessageEmbeds({
  embeds,
  onPrimary = false,
}: {
  embeds?: MessageEmbed[];
  onPrimary?: boolean;
}) {
  if (!embeds || embeds.length === 0) return null;
  return (
    <ul aria-label="Vistas previas de links" className="mt-1.5 flex flex-col gap-2">
      {embeds.map((embed) => (
        <li key={embed.url}>
          {embed.type === 'image' && embed.image ? (
            <a
              className="inline-block"
              data-embed="image"
              href={embed.url}
              rel="noopener noreferrer nofollow"
              target="_blank"
            >
              <EmbedImage
                alt="Imagen del link"
                className="max-h-72 max-w-full rounded-xl object-contain sm:max-w-sm"
                src={embed.image.url}
              />
            </a>
          ) : (
            <LinkCard embed={embed} onPrimary={onPrimary} />
          )}
        </li>
      ))}
    </ul>
  );
}
