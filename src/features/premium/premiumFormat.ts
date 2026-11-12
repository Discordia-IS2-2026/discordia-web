import type { PremiumPlan } from '../../services/types';

type PlanTerms = Pick<PremiumPlan, 'frequency' | 'interval'>;

/** "ARS 2.500" o "ARS 9.999,99": los centavos solo si los hay. */
export function formatPlanPrice(plan: Pick<PremiumPlan, 'amountMinor' | 'currency'>): string {
  const minor = Number(plan.amountMinor);
  const hasCents = minor % 100 !== 0;
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: plan.currency,
    currencyDisplay: 'code',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })
    .format(minor / 100)
    .replace(/\u00a0/g, ' ');
}

const isMonths = (plan: PlanTerms, months: number) =>
  plan.interval === 'MONTHS' && plan.frequency === months;

/** Nombre corto del plan para el selector: lo deriva de la periodicidad. */
export function planTitle(plan: PremiumPlan): string {
  if (isMonths(plan, 1)) return 'Mensual';
  if (isMonths(plan, 12)) return 'Anual';
  return plan.name;
}

/** "por mes", "por año", "cada 3 meses", "cada 7 días". */
export function planPeriod(plan: PlanTerms): string {
  if (isMonths(plan, 1)) return 'por mes';
  if (isMonths(plan, 12)) return 'por año';
  const unit = plan.interval === 'MONTHS' ? 'meses' : 'días';
  return plan.frequency === 1 && plan.interval === 'DAYS'
    ? 'por día'
    : `cada ${plan.frequency} ${unit}`;
}

/** "Anual · ARS 25.000/año" (tarjeta de plan activo). */
export function planSummary(plan: PremiumPlan): string {
  const suffix = isMonths(plan, 1) ? '/mes' : isMonths(plan, 12) ? '/año' : ` ${planPeriod(plan)}`;
  return `${planTitle(plan)} · ${formatPlanPrice(plan)}${suffix}`;
}

/** Meses gratis del plan anual frente a pagar 12 mensuales (null si no ahorra). */
export function freeMonths(plan: PremiumPlan, plans: PremiumPlan[]): number | null {
  if (!isMonths(plan, 12)) return null;
  const monthly = plans.find((item) => isMonths(item, 1) && item.currency === plan.currency);
  if (!monthly) return null;
  const months = Math.floor(12 - Number(plan.amountMinor) / Number(monthly.amountMinor));
  return months > 0 ? months : null;
}

/** "12 de diciembre de 2026". */
export const formatPremiumDate = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(iso),
  );
