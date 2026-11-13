import { Button } from '../../ui/Button';
import { usePremium } from './PremiumContext';

/** Contratación o gestión de la suscripción; la corona indica la vigencia. */
export function PremiumProfileButton({ className }: { className?: string }) {
  const { isPremium, status, openPremium } = usePremium();
  return (
    <Button className={className} onClick={openPremium} variant="secondary">
      {status !== 'ready' ? 'Discordia Premium' : isPremium ? 'Mi suscripción' : 'Hacete Premium'}
    </Button>
  );
}
