import { cx } from '../../ui/cx';
import { usePremium } from './PremiumContext';

/** "Hacete Premium" / "Premium activo" del perfil: los dos abren el modal. */
export function PremiumProfileButton({ className }: { className?: string }) {
  const { isPremium, openPremium } = usePremium();
  return (
    <button
      className={cx(
        'press rounded-xl px-4 py-2.5 text-sm font-bold shadow-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300',
        isPremium
          ? 'border border-premium-400/30 bg-premium-500/10 text-premium-200'
          : 'text-fg shadow-premium-500/15 tone-premium-cta hover:brightness-110',
        className,
      )}
      onClick={openPremium}
      type="button"
    >
      {isPremium ? 'Premium activo' : 'Hacete Premium'}
    </button>
  );
}
