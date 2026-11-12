import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/**
 * Insignia del perfil propio. Solo se muestra con la cobertura que confirma
 * billing; que otros la vean necesita que users/servers expongan el estado
 * premium de cada usuario (hoy billing solo responde por el actor).
 */
export function PremiumBadge({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex animate-pop items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-premium-200 ring-1 ring-premium-400/20 tone-premium-soft',
        className,
      )}
      data-premium-badge=""
    >
      <Icon name="diamond" size={14} />
      Premium
    </span>
  );
}
