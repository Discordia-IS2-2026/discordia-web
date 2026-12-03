import { Link } from 'react-router-dom';

import { formatCustomStatus, usePresenceControls } from '@discordia/core';
import type { PresenceChoice, RegisteredUser, UserProfile } from '@discordia/core';

import { LogoutButton } from '../../components/LogoutButton';
import { PushNotificationsToggle } from '../../components/PushNotificationsToggle';
import { ACCOUNT_SECURITY_PATH, APPEARANCE_PATH, SOUNDS_PATH } from '../../routes/paths';
import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { PremiumBadge } from '../premium/PremiumBadge';
import { usePremium } from '../premium/PremiumContext';
import { formatPremiumDate, planSummary } from '../premium/premiumFormat';
import { PremiumProfileButton } from '../premium/PremiumProfileButton';
import { ProfileConnections } from './ProfileConnections';

// CA3: la elección manual. `auto` = en línea / ausente según la actividad.
const STATUS_OPTIONS: { value: PresenceChoice; label: string; dot: Presence }[] = [
  { value: 'auto', label: 'En línea', dot: 'online' },
  { value: 'dnd', label: 'No molestar', dot: 'dnd' },
  { value: 'invisible', label: 'Invisible', dot: 'offline' },
];

const joinDate = (iso: string | undefined) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
    : null;
};

interface ProfileViewProps {
  user: RegisteredUser;
  profile: UserProfile | null;
  serverCount: number;
  titleId: string;
  onEdit: () => void;
  onClose: () => void;
}

/** Perfil propio como en el prototipo: banner, avatar, estado y datos de la cuenta. */
export function ProfileView({
  user,
  profile,
  serverCount,
  titleId,
  onEdit,
  onClose,
}: ProfileViewProps) {
  const { choice, setChoice } = usePresenceControls();
  const status = STATUS_OPTIONS.find((option) => option.value === choice) ?? STATUS_OPTIONS[0];
  const customStatus = formatCustomStatus(profile);
  const name = profile?.name ?? user.name;
  const joined = joinDate(profile?.created_at ?? user.created_at);
  const premium = usePremium();

  return (
    <>
      <div className="relative h-40 tone-banner">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_20%_30%,white_0,transparent_25%),radial-gradient(circle_at_80%_60%,white_0,transparent_20%)]"
        />
        <IconButton
          className="absolute top-4 right-4 grid h-9 w-9 place-items-center rounded-xl bg-black/25 text-fg backdrop-blur hover:bg-black/40"
          icon="x"
          label="Cerrar perfil"
          onClick={onClose}
        />
      </div>
      <div className="relative px-6 pb-7">
        <div className="-mt-10 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 sm:flex-nowrap">
          {profile?.avatar_url ? (
            <img
              alt={`Avatar de ${name}`}
              className="h-24 w-24 shrink-0 animate-pop-slow rounded-sheet border-[6px] border-surface-sunken object-cover"
              src={profile.avatar_url}
            />
          ) : (
            <Avatar
              className="shrink-0 animate-pop-slow border-[6px] border-surface-sunken text-2xl font-extrabold"
              id={user.id}
              name={name}
              presence={status.dot}
              presenceRing="border-surface-sunken"
              size="xl"
              tone="tone-self"
            />
          )}
          {/* Desde sm, centrados sobre el borde del banner (fila arranca 40px arriba; botones de 40px → mt-5). */}
          <div className="mb-3 ml-auto flex max-w-full flex-wrap justify-end gap-2.5 sm:mt-5 sm:mb-0 sm:self-start">
            <PremiumProfileButton className="min-h-10 flex-1 whitespace-nowrap" />
            <Button className="min-h-10 flex-1 whitespace-nowrap" onClick={onEdit}>
              Editar perfil
            </Button>
          </div>
        </div>

        <div className="mt-5 flex min-w-0 items-center gap-2">
          <h2 className="min-w-0 text-2xl font-extrabold [overflow-wrap:anywhere]" id={titleId}>
            {name}
          </h2>
          {premium.isPremium && <PremiumBadge />}
        </div>
        <p className="mt-1 text-sm text-fg-subtle [overflow-wrap:anywhere]">{user.email}</p>
        {premium.status !== 'ready' && (
          <p className="mt-2 text-xs text-fg-subtle" role="status">
            {premium.status === 'loading'
              ? 'Consultando estado Premium…'
              : 'No pudimos verificar tu estado Premium.'}
            {premium.status === 'error' && (
              <button
                className="ml-2 underline focus-visible:outline-2 focus-visible:outline-primary-300"
                onClick={() => void premium.refresh().catch(() => {})}
                type="button"
              >
                Reintentar
              </button>
            )}
          </p>
        )}
        {customStatus && <p className="mt-2 text-sm text-fg-secondary">{customStatus}</p>}
        {profile?.bio && <p className="mt-4 text-sm leading-6 text-fg-secondary">{profile.bio}</p>}

        <fieldset className="mt-6">
          <legend className="mb-3 text-xs font-bold tracking-wider text-fg-subtle uppercase">
            Estado
          </legend>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((option) => (
              <label
                className={cx(
                  'flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-primary-300',
                  choice === option.value
                    ? 'bg-primary-500/15 text-primary-200'
                    : 'bg-white/5 text-fg-muted hover:text-fg',
                )}
                key={option.value}
              >
                <input
                  checked={choice === option.value}
                  className="sr-only"
                  name="presence-choice"
                  onChange={() => setChoice(option.value)}
                  type="radio"
                  value={option.value}
                />
                <span
                  aria-hidden="true"
                  className={cx(
                    'h-2.5 w-2.5 rounded-full',
                    {
                      online: 'bg-status-online',
                      dnd: 'bg-status-dnd',
                      offline: 'bg-status-offline',
                      away: 'bg-status-away',
                    }[option.dot],
                  )}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-6 grid grid-cols-3 gap-3">
          {/* TODO(backend): no hay amigos ni un contador de mensajes por usuario. */}
          {[
            ['—', 'Amigos'],
            [String(serverCount), 'Servidores'],
            ['—', 'Mensajes'],
          ].map(([value, label]) => (
            <div
              className="rounded-2xl border border-white/5 bg-white/[0.03] p-3 text-center"
              key={label}
            >
              <p className="font-extrabold">{value}</p>
              <p className="mt-0.5 text-[10px] text-fg-faint">{label}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-white/5 bg-surface-header p-4">
          <p className="mb-3 text-xs font-bold tracking-wider text-fg-subtle uppercase">
            Acerca de mí
          </p>
          {joined && (
            <div className="flex items-center gap-3 text-sm text-fg-secondary">
              <Icon className="text-primary-400" name="calendar" />
              <span>Registrado en {joined}</span>
            </div>
          )}
          {premium.isPremium && (
            <div
              className="mt-3 flex items-start gap-3 text-sm text-fg-secondary"
              data-premium-plan=""
            >
              <Icon className="mt-0.5 text-premium-400" name="diamond" />
              <span>
                <span className="block">
                  {premium.plan ? planSummary(premium.plan) : 'Discordia Premium'}
                </span>
                {premium.validUntil && (
                  <span className="block text-xs text-fg-subtle">
                    Vigente hasta el {formatPremiumDate(premium.validUntil)}
                  </span>
                )}
              </span>
            </div>
          )}
          <ProfileConnections onNavigate={onClose} />
        </div>

        <div className="mt-6 flex items-center gap-2">
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-bold transition-colors hover:bg-white/10"
            onClick={onClose}
            to={ACCOUNT_SECURITY_PATH}
          >
            <Icon name="shield" size={16} />
            Seguridad
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-bold transition-colors hover:bg-white/10"
            onClick={onClose}
            to={APPEARANCE_PATH}
          >
            <Icon name="sparkles" size={16} />
            Apariencia
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-bold transition-colors hover:bg-white/10"
            onClick={onClose}
            to={SOUNDS_PATH}
          >
            <Icon name="volume" size={16} />
            Sonidos
          </Link>
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-bold transition-colors hover:bg-white/10"
            onClick={onClose}
            to="/points"
          >
            <Icon name="gift" size={16} />
            Comprar puntos
          </Link>
          <LogoutButton className="ml-auto rounded-xl p-2.5 text-fg-muted hover:bg-white/5 hover:text-danger-400" />
        </div>
        <PushNotificationsToggle />
      </div>
    </>
  );
}
