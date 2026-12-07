import { useEffect, useRef, useState } from 'react';

import {
  CALL_RING_SECONDS,
  CALL_RINGTONES,
  MESSAGE_SOUNDS,
  clampRingtoneStart,
  formatSoundTime,
  getUserErrorMessage,
  maxRingtoneStart,
  resolveCallRingtone,
  resolveMessageSound,
  useSoundPreferences,
} from '@discordia/core';
import type { SoundKind, SoundOption, SoundPreferences } from '@discordia/core';

import { previewSound } from '../sounds/soundPlayer';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Icon } from '../ui/Icon';

type Playing = { kind: SoundKind; id: string } | null;

/** Tono de llamada (y desde qué segundo suena) y sonido de mensaje, guardados en la cuenta. */
export function SoundsPage() {
  const { preferences, save } = useSoundPreferences();
  const saved = resolveCallRingtone(preferences);
  const savedMessage = resolveMessageSound(preferences);

  const [ringtone, setRingtone] = useState<SoundOption>(saved.sound);
  const [start, setStart] = useState(saved.startSeconds);
  const [messageSound, setMessageSound] = useState<SoundOption>(savedMessage);
  const [playing, setPlaying] = useState<Playing>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  // El perfil puede llegar después del primer render: tomar lo guardado.
  const savedKey = `${preferences.call_ringtone}:${preferences.call_ringtone_start}:${preferences.message_sound}`;
  useEffect(() => {
    const current = resolveCallRingtone(preferences);
    setRingtone(current.sound);
    setStart(current.startSeconds);
    setMessageSound(resolveMessageSound(preferences));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  // Salir de la página corta la vista previa.
  useEffect(() => () => stopRef.current?.(), []);

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(null);
  };
  const play = (kind: SoundKind, sound: SoundOption, startSeconds = 0) => {
    stopRef.current = previewSound(kind, sound, {
      startSeconds,
      onEnd: () => setPlaying((current) => (current?.id === sound.id ? null : current)),
    });
    setPlaying({ kind, id: sound.id });
  };
  const toggle = (kind: SoundKind, sound: SoundOption, startSeconds = 0) =>
    playing?.kind === kind && playing.id === sound.id ? stop() : play(kind, sound, startSeconds);

  const chooseRingtone = (sound: SoundOption) => {
    setRingtone(sound);
    setStart(0);
    setNotice(null);
    play('call', sound, 0);
  };
  const chooseMessageSound = (sound: SoundOption) => {
    setMessageSound(sound);
    setNotice(null);
    play('message', sound);
  };

  const next: SoundPreferences = {
    call_ringtone: ringtone.id,
    call_ringtone_start: clampRingtoneStart(ringtone, start),
    message_sound: messageSound.id,
  };
  const dirty =
    next.call_ringtone !== preferences.call_ringtone ||
    next.call_ringtone_start !== preferences.call_ringtone_start ||
    next.message_sound !== preferences.message_sound;

  const submit = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await save(next);
      setNotice('Listo: tus sonidos se guardaron en tu cuenta.');
    } catch (caught) {
      setError(getUserErrorMessage(caught, 'No se pudieron guardar los sonidos.'));
    } finally {
      setSaving(false);
    }
  };

  const maxStart = maxRingtoneStart(ringtone);
  const isPlaying = (kind: SoundKind, id: string) => playing?.kind === kind && playing.id === id;

  const option = (kind: SoundKind, sound: SoundOption, selected: boolean, onChoose: () => void) => (
    <li key={sound.id}>
      <div
        className={cx(
          'flex items-center gap-3 rounded-xl border px-3 py-2 transition-colors',
          selected
            ? 'border-primary-400/60 bg-primary-500/10'
            : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.05]',
        )}
      >
        <button
          aria-label={
            isPlaying(kind, sound.id) ? `Detener ${sound.label}` : `Escuchar ${sound.label}`
          }
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/5 text-fg-secondary hover:bg-white/10 hover:text-fg"
          onClick={() => toggle(kind, sound, kind === 'call' && selected ? start : 0)}
          type="button"
        >
          <Icon name={isPlaying(kind, sound.id) ? 'x' : 'volume'} size={16} />
        </button>
        <button
          aria-pressed={selected}
          className="min-w-0 flex-1 text-left"
          onClick={onChoose}
          type="button"
        >
          <span className="block truncate text-sm font-semibold">{sound.label}</span>
          <span className="block truncate text-xs text-fg-subtle">
            {sound.artist}
            {kind === 'call' ? ` · ${formatSoundTime(sound.durationSeconds)}` : ''}
          </span>
        </button>
        {selected && <Icon className="shrink-0 text-primary-300" name="check" size={18} />}
      </div>
    </li>
  );

  return (
    // El <main> del shell no scrollea: la página trae su propio contenedor.
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="servers-overview">
        <div className="overview-heading">
          <div>
            <p className="section-kicker">Tu cuenta</p>
            <h1>Sonidos</h1>
            <p>
              Elegí cómo suenan las llamadas y los mensajes nuevos. Se guardan en tu cuenta, así
              suenan igual en la web y en el celular.
            </p>
          </div>
        </div>

        <section aria-labelledby="ringtone-title" className="mt-8">
          <h2 className="text-lg font-extrabold" id="ringtone-title">
            Tono de llamada
          </h2>
          <p className="mt-1 text-sm text-fg-subtle">
            Una llamada suena hasta {CALL_RING_SECONDS} segundos: elegí la canción y desde qué parte
            arranca.
          </p>

          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{ringtone.label}</span>
                <span className="block text-xs text-fg-subtle">
                  Suena de {formatSoundTime(clampRingtoneStart(ringtone, start))} a{' '}
                  {formatSoundTime(clampRingtoneStart(ringtone, start) + CALL_RING_SECONDS)}
                </span>
              </span>
              <Button
                onClick={() => toggle('call', ringtone, clampRingtoneStart(ringtone, start))}
                size="sm"
                variant="secondary"
              >
                <Icon name={isPlaying('call', ringtone.id) ? 'x' : 'volume'} size={14} />
                {isPlaying('call', ringtone.id) ? 'Detener' : 'Escuchar desde acá'}
              </Button>
            </div>
            <label className="mt-4 block">
              <span className="sr-only">Inicio del tono de llamada</span>
              <input
                aria-valuetext={formatSoundTime(start)}
                className="w-full accent-[var(--color-primary-400)]"
                disabled={maxStart === 0}
                max={maxStart}
                min={0}
                onChange={(event) => {
                  setStart(Number(event.target.value));
                  setNotice(null);
                  if (isPlaying('call', ringtone.id)) stop();
                }}
                onPointerUp={() => play('call', ringtone, clampRingtoneStart(ringtone, start))}
                step={1}
                type="range"
                value={clampRingtoneStart(ringtone, start)}
              />
            </label>
            <div className="mt-1 flex justify-between text-[11px] text-fg-faint">
              <span>0:00</span>
              <span>{formatSoundTime(ringtone.durationSeconds)}</span>
            </div>
          </div>

          <ul aria-label="Canciones" className="mt-4 grid gap-2 sm:grid-cols-2">
            {CALL_RINGTONES.map((sound) =>
              option('call', sound, sound.id === ringtone.id, () => chooseRingtone(sound)),
            )}
          </ul>
        </section>

        <section aria-labelledby="message-sound-title" className="mt-10">
          <h2 className="text-lg font-extrabold" id="message-sound-title">
            Sonido de mensaje
          </h2>
          <p className="mt-1 text-sm text-fg-subtle">
            Suena con los mensajes directos, las menciones y los canales con notificaciones de todos
            los mensajes. No suena en la conversación que tenés abierta.
          </p>
          <ul aria-label="Sonidos de mensaje" className="mt-4 grid gap-2 sm:grid-cols-3">
            {MESSAGE_SOUNDS.map((sound) =>
              option('message', sound, sound.id === messageSound.id, () =>
                chooseMessageSound(sound),
              ),
            )}
          </ul>
        </section>

        <div className="sticky bottom-0 mt-8 flex flex-wrap items-center gap-3 border-t border-white/5 bg-surface/90 py-4 backdrop-blur">
          <Button disabled={!dirty || saving} loading={saving} onClick={() => void submit()}>
            Guardar sonidos
          </Button>
          {(error || notice) && (
            <p
              className={cx('text-sm', error ? 'text-danger-300' : 'text-success-300')}
              role={error ? 'alert' : 'status'}
            >
              {error ?? notice}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
