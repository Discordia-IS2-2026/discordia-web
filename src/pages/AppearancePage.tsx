import { useEffect, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';
import type { ThemeId } from '@discordia/core';

import {
  THEME_PRESETS,
  customThemeColors,
  hasReadableAccent,
  isHexColor,
  isReadableBackground,
} from '../theme/themes';
import type { ThemeColors } from '../theme/themes';
import { useTheme } from '../theme/themeContext';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Icon } from '../ui/Icon';

const DEFAULT_CUSTOM = { accent: '#615fff', background: '#0b0b12' };

/** Miniatura del tema: barra lateral, mensajes y un botón con sus colores. */
function ThemeSwatch({ colors }: { colors: ThemeColors }) {
  const surface = `color-mix(in oklab, ${colors.background}, white 7%)`;
  const panel = `color-mix(in oklab, ${colors.background}, white 13%)`;
  return (
    <span
      aria-hidden="true"
      className="flex h-20 overflow-hidden rounded-xl border border-white/10"
      style={{ background: colors.background }}
    >
      <span className="flex w-5 flex-col items-center gap-1 py-2">
        <span className="h-3 w-3 rounded-full" style={{ background: colors.accent }} />
        <span className="h-3 w-3 rounded-full" style={{ background: panel }} />
      </span>
      <span className="w-12" style={{ background: surface }} />
      <span className="flex flex-1 flex-col justify-end gap-1.5 p-2">
        <span className="h-1.5 w-3/4 rounded-full" style={{ background: panel }} />
        <span className="h-1.5 w-1/2 rounded-full" style={{ background: panel }} />
        <span
          className="mt-1 h-3 w-12 rounded-full"
          style={{
            backgroundImage: `linear-gradient(to right, ${colors.accent}, ${colors.secondary})`,
          }}
        />
      </span>
    </span>
  );
}

/** Tema de la interfaz: 9 predefinidos y uno personalizado, guardados en la cuenta. */
export function AppearancePage() {
  const { appearance, saveAppearance, previewAppearance } = useTheme();
  const current: ThemeId = appearance?.theme ?? 'default';
  const [accent, setAccent] = useState(appearance?.custom_accent ?? DEFAULT_CUSTOM.accent);
  const [background, setBackground] = useState(
    appearance?.custom_background ?? DEFAULT_CUSTOM.background,
  );
  const [isEditingCustom, setIsEditingCustom] = useState(false);
  const [saving, setSaving] = useState<ThemeId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // El perfil puede llegar después del primer render: tomar sus colores guardados.
  const savedAccent = appearance?.custom_accent;
  const savedBackground = appearance?.custom_background;
  useEffect(() => {
    if (isEditingCustom) return;
    if (savedAccent) setAccent(savedAccent);
    if (savedBackground) setBackground(savedBackground);
  }, [isEditingCustom, savedAccent, savedBackground]);

  const validColors = isHexColor(accent) && isHexColor(background);
  const readableBackground = validColors && isReadableBackground(background);
  const readableAccent = validColors && hasReadableAccent(accent);

  // Vista previa en vivo mientras se eligen los colores personalizados.
  useEffect(() => {
    if (!isEditingCustom || !readableBackground) {
      previewAppearance(null);
      return;
    }
    previewAppearance({ theme: 'custom', custom_accent: accent, custom_background: background });
  }, [accent, background, isEditingCustom, previewAppearance, readableBackground]);
  useEffect(() => () => previewAppearance(null), [previewAppearance]);

  const choose = async (theme: ThemeId) => {
    setSaving(theme);
    setError(null);
    setNotice(null);
    try {
      if (theme === 'custom') {
        await saveAppearance({
          theme,
          custom_accent: accent.toLowerCase(),
          custom_background: background.toLowerCase(),
        });
        setIsEditingCustom(false);
      } else {
        setIsEditingCustom(false);
        await saveAppearance({ theme });
      }
      setNotice('Tema guardado en tu cuenta.');
    } catch (caught) {
      setError(getUserErrorMessage(caught, 'No pudimos guardar el tema. Intentá de nuevo.'));
    } finally {
      setSaving(null);
    }
  };

  const colorField = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="grid gap-1.5 text-sm font-semibold">
      {label}
      <span className="flex items-center gap-2">
        <input
          aria-label={`${label} (selector)`}
          className="h-10 w-12 cursor-pointer rounded-lg border border-white/10 bg-transparent"
          onChange={(event) => onChange(event.target.value)}
          type="color"
          value={isHexColor(value) ? value : '#000000'}
        />
        <input
          aria-label={`${label} (hexadecimal)`}
          className="w-28 rounded-lg border border-white/10 bg-field px-3 py-2 font-mono text-sm uppercase text-fg outline-none focus:border-primary-400"
          maxLength={7}
          onChange={(event) => onChange(event.target.value.trim())}
          spellCheck={false}
          value={value}
        />
      </span>
    </label>
  );

  return (
    // El <main> del shell no scrollea: la página trae su propio contenedor.
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="servers-overview">
        <div className="overview-heading">
          <div>
            <p className="section-kicker">Tu cuenta</p>
            <h1>Apariencia</h1>
            <p>Elegí los colores de Discordia. El tema se guarda en tu cuenta.</p>
          </div>
        </div>

        {(error || notice) && (
          <p
            className={cx('mt-6 text-sm', error ? 'text-danger-300' : 'text-success-300')}
            role={error ? 'alert' : 'status'}
          >
            {error ?? notice}
          </p>
        )}

        <section aria-labelledby="theme-presets-title" className="mt-8">
          <h2 className="text-lg font-extrabold" id="theme-presets-title">
            Temas
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const selected = current === preset.id && !isEditingCustom;
              return (
                <li key={preset.id}>
                  <button
                    aria-pressed={selected}
                    className={cx(
                      'grid w-full gap-3 rounded-2xl border p-3 text-left transition-colors',
                      selected
                        ? 'border-primary-400 bg-primary-500/10'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/5',
                    )}
                    disabled={saving !== null}
                    onClick={() => void choose(preset.id)}
                    type="button"
                  >
                    <ThemeSwatch colors={preset.colors} />
                    <span className="flex items-start justify-between gap-2">
                      <span>
                        <span className="block text-sm font-bold">{preset.name}</span>
                        <span className="block text-xs text-fg-subtle">{preset.description}</span>
                      </span>
                      {selected && <Icon className="shrink-0 text-primary-300" name="check" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          aria-labelledby="theme-custom-title"
          className={cx(
            'mt-8 grid gap-4 rounded-2xl border p-5',
            current === 'custom' || isEditingCustom
              ? 'border-primary-400 bg-primary-500/5'
              : 'border-white/10 bg-white/[0.02]',
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold" id="theme-custom-title">
                Personalizado
              </h2>
              <p className="mt-1 text-sm text-fg-subtle">
                Elegí un color de acento y uno de fondo; el resto de la paleta se arma sola.
              </p>
            </div>
            {current === 'custom' && !isEditingCustom && (
              <span className="rounded-full bg-primary-500/15 px-3 py-1 text-xs font-bold text-primary-200">
                En uso
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-6">
            {colorField('Acento', accent, (value) => {
              setIsEditingCustom(true);
              setAccent(value);
            })}
            {colorField('Fondo', background, (value) => {
              setIsEditingCustom(true);
              setBackground(value);
            })}
            {validColors && (
              <div className="w-56">
                <ThemeSwatch colors={customThemeColors(accent, background)} />
              </div>
            )}
          </div>

          {!validColors ? (
            <p className="text-xs text-danger-300" role="alert">
              Usá colores en formato #RRGGBB.
            </p>
          ) : !readableBackground ? (
            <p className="text-xs text-danger-300" role="alert">
              Ese fondo es muy claro: el texto de Discordia es claro y no se leería. Elegí un fondo
              más oscuro.
            </p>
          ) : (
            !readableAccent && (
              <p className="text-xs text-warning-300">
                El acento es muy claro: el texto blanco de los botones puede costar leerse.
              </p>
            )
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!readableBackground || saving !== null}
              loading={saving === 'custom'}
              onClick={() => void choose('custom')}
            >
              {current === 'custom' && !isEditingCustom ? 'Guardar de nuevo' : 'Usar este tema'}
            </Button>
            {isEditingCustom && (
              <Button
                disabled={saving !== null}
                onClick={() => {
                  setIsEditingCustom(false);
                  setAccent(savedAccent ?? DEFAULT_CUSTOM.accent);
                  setBackground(savedBackground ?? DEFAULT_CUSTOM.background);
                }}
                variant="secondary"
              >
                Descartar cambios
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
