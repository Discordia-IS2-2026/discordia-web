import { activityLabel, formatActivityTrack } from '@discordia/core';
import type { UserActivity } from '@discordia/core';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/** Solo se enlaza a Spotify: el link viene de un tercero vía presence. */
function safeSpotifyUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'open.spotify.com'
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** Línea corta para listas (miembros, MDs): "♪ Tema — Artista". */
export function SpotifyActivityLine({
  activity,
  className,
}: {
  activity: UserActivity;
  className?: string;
}) {
  const track = formatActivityTrack(activity);
  return (
    <span
      className={cx('flex min-w-0 items-center gap-1 text-[11px] text-fg-subtle', className)}
      data-activity={activity.kind}
      title={`${activityLabel(activity)}: ${track}`}
    >
      <Icon
        className={cx('shrink-0', activity.isPlaying ? 'text-success-400' : 'text-fg-faint')}
        name="music"
        size={12}
      />
      <span className="sr-only">{activityLabel(activity)}: </span>
      <span className="truncate">{track}</span>
    </span>
  );
}

/** Tarjeta del perfil: carátula, tema (con link a Spotify), artista y álbum. */
export function SpotifyActivityCard({ activity }: { activity: UserActivity }) {
  const trackUrl = safeSpotifyUrl(activity.trackUrl);
  return (
    <section
      aria-label={activityLabel(activity)}
      className="mt-3 rounded-xl bg-white/[0.03] p-3"
      data-activity={activity.kind}
    >
      <h3 className="flex items-center gap-1.5 text-[10px] font-bold text-fg-faint uppercase">
        <Icon
          className={activity.isPlaying ? 'text-success-400' : undefined}
          name="music"
          size={12}
        />
        {activityLabel(activity)}
      </h3>
      <div className="mt-2 flex min-w-0 items-center gap-3">
        {activity.albumArtUrl ? (
          <img
            alt={activity.album ? `Portada de ${activity.album}` : 'Portada del álbum'}
            className="size-14 shrink-0 rounded-lg object-cover"
            referrerPolicy="no-referrer"
            src={activity.albumArtUrl}
          />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-white/5 text-fg-faint">
            <Icon name="music" size={22} />
          </span>
        )}
        <div className="min-w-0 text-sm">
          {trackUrl ? (
            <a
              className="block truncate font-semibold hover:underline"
              href={trackUrl}
              rel="noopener noreferrer"
              target="_blank"
              title={activity.title}
            >
              {activity.title}
            </a>
          ) : (
            <p className="truncate font-semibold" title={activity.title}>
              {activity.title}
            </p>
          )}
          {activity.artist && (
            <p className="truncate text-xs text-fg-secondary" title={activity.artist}>
              de {activity.artist}
            </p>
          )}
          {activity.album && (
            <p className="truncate text-xs text-fg-subtle" title={activity.album}>
              en {activity.album}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
