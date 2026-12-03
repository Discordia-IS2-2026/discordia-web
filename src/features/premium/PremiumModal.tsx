import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

import type { PremiumPlan } from '../../services/types';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { CheckoutWindowError, reserveCheckoutWindow } from '../../lib/checkoutWindow';
import { usePremium } from './PremiumContext';
import { PREMIUM_BENEFITS } from './premiumBenefits';
import { PremiumRenewalActions } from './PremiumRenewalActions';
import {
  billingCode,
  checkoutErrorMessage,
  isSafeCheckoutUrl,
  needsNewIdempotencyKey,
} from './premiumErrors';
import {
  formatPlanPrice,
  formatPremiumDate,
  freeMonths,
  planPeriod,
  planSummary,
  planTitle,
} from './premiumFormat';

const CONFIRMATION_PENDING_MESSAGE =
  'Estamos confirmando tu suscripción con Mercado Pago. Probá de nuevo en unos segundos.';

const newIdempotencyKey = () => `premium-${crypto.randomUUID()}`;

/** Por defecto el anual (como el prototipo); si no hay, el primero. */
const defaultPlan = (plans: PremiumPlan[]) =>
  plans.find((plan) => plan.interval === 'MONTHS' && plan.frequency === 12) ?? plans[0] ?? null;

interface PremiumModalProps {
  onClose: () => void;
  /** Transporte del checkout; en los tests se reemplaza sin abrir pestañas. */
  navigateTo?: (url: string) => void;
}

/**
 * Modal de Discordia Premium (prototipo de Figma Make): beneficios, selector de
 * plan y pago con Mercado Pago. Billing crea el checkout y devuelve su URL; el
 * front solo redirige. Al volver, /premium/* consulta el estado real.
 */
export function PremiumModal({ onClose, navigateTo }: PremiumModalProps) {
  const premium = usePremium();
  const titleId = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [step, setStep] = useState<'checkout' | 'redirecting' | 'error'>('checkout');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // Una clave por intento y plan: un doble clic o un reintento tras un timeout
  // son el mismo intento para billing (replay), no un segundo checkout.
  const attempt = useRef<{ planId: string; key: string } | null>(null);
  // El estado de React tarda un render: el ref corta el segundo clic en el acto.
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const reservedWindow = useRef<ReturnType<typeof reserveCheckoutWindow> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reservedWindow.current?.close();
    };
  }, []);

  const { refresh } = premium;
  useEffect(() => {
    // Al abrir, el estado más fresco (el pago pudo confirmarse en otra pestaña).
    refresh().catch(() => {});
  }, [refresh]);

  const plans = premium.plans;
  const selected = plans.find((plan) => plan.id === selectedId) ?? defaultPlan(plans);
  const pendingCheckoutUrl =
    premium.phase === 'pending' ? (premium.subscription?.checkoutUrl ?? null) : null;

  function fail(message: string) {
    inFlight.current = false;
    setError(message);
    setStep('error');
  }

  function redirect(url: string, reserved?: ReturnType<typeof reserveCheckoutWindow>) {
    let checkout = reserved;
    try {
      if (!isSafeCheckoutUrl(url)) throw new Error('Invalid checkout URL');
      checkout ??= reserveCheckoutWindow(navigateTo);
      checkout.navigate(url);
      if (!reserved) setStep('checkout');
      return true;
    } catch (caught) {
      fail(caught instanceof CheckoutWindowError ? caught.message : checkoutErrorMessage(caught));
      return false;
    } finally {
      checkout?.close();
    }
  }

  async function pay() {
    if (inFlight.current || !selected) return;
    inFlight.current = true;
    setError(null);
    setStep('redirecting');
    if (attempt.current?.planId !== selected.id)
      attempt.current = { planId: selected.id, key: newIdempotencyKey() };
    let checkout: ReturnType<typeof reserveCheckoutWindow> | undefined;
    try {
      checkout = reserveCheckoutWindow(navigateTo);
      reservedWindow.current = checkout;
      const subscription = await premium.startCheckout(selected.id, attempt.current.key);
      if (!mounted.current) return;
      if (subscription.checkoutUrl) {
        if (!redirect(subscription.checkoutUrl, checkout)) return;
        await refresh().catch(() => {});
        if (mounted.current) setStep('checkout');
        return;
      }
      // 202: billing todavía confirma con MP. No se crea otro: se reintenta la misma clave.
      fail(CONFIRMATION_PENDING_MESSAGE);
    } catch (caught) {
      if (!mounted.current) return;
      if (billingCode(caught) === 'PREMIUM_SUBSCRIPTION_EXISTS') {
        // Ya hay un intento abierto (otra pestaña, o volvió sin pagar): se retoma ese.
        const snapshot = await refresh().catch(() => null);
        if (!mounted.current) return;
        const url = snapshot?.subscription?.checkoutUrl;
        inFlight.current = false;
        if (snapshot?.phase === 'pending' && url) {
          if (redirect(url, checkout)) setStep('checkout');
          return;
        }
        setStep('checkout');
        return;
      }
      if (needsNewIdempotencyKey(caught)) attempt.current = null;
      fail(caught instanceof CheckoutWindowError ? caught.message : checkoutErrorMessage(caught));
    } finally {
      checkout?.close();
      if (reservedWindow.current === checkout) reservedWindow.current = null;
      inFlight.current = false;
    }
  }

  async function checkAgain() {
    setChecking(true);
    await refresh().catch(() => {});
    setChecking(false);
  }

  const redirecting = step === 'redirecting';

  return (
    <Modal busy={redirecting || cancelling} labelledBy={titleId} onClose={onClose} variant="wide">
      <div className="flex h-full flex-col md:max-h-[92dvh]">
        <header className="relative shrink-0 overflow-hidden px-6 py-7 tone-premium md:px-8">
          <div aria-hidden="true" className="absolute inset-0 opacity-20 premium-glow" />
          <div className="relative flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] border border-white/20 bg-white/15 text-fg shadow-xl backdrop-blur">
              <Icon name="diamond" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-extrabold" id={titleId}>
                Discordia Premium
              </span>
              <span className="mt-1 block text-sm text-primary-200/80">
                Más expresión, más espacio y beneficios en toda la comunidad.
              </span>
            </span>
          </div>
          <button
            aria-label="Cerrar Premium"
            className="absolute top-4 right-4 grid h-9 w-9 place-items-center rounded-xl bg-black/20 text-fg backdrop-blur transition hover:bg-black/35 focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50"
            disabled={redirecting || cancelling}
            onClick={onClose}
            type="button"
          >
            <Icon name="x" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 md:p-7">
          {premium.isPremium ? (
            <PremiumActiveView onClose={onClose} />
          ) : step === 'error' ? (
            <PremiumErrorView
              message={error ?? checkoutErrorMessage(null)}
              onBack={() => setStep('checkout')}
              onRetry={() => void pay()}
            />
          ) : (
            <>
              <BenefitGrid />

              {pendingCheckoutUrl ? (
                <PendingNotice
                  actionLabel="Continuar pago"
                  description={
                    premium.plan
                      ? `Iniciaste el plan ${planSummary(premium.plan)} y todavía no se confirmó el pago.`
                      : 'Iniciaste un pago y todavía no se confirmó.'
                  }
                  onAction={() => redirect(pendingCheckoutUrl)}
                  title="Tenés un pago pendiente"
                />
              ) : premium.phase === 'pending' ? (
                <PendingNotice
                  actionLabel="Volver a verificar"
                  busy={checking}
                  description="Cuando Mercado Pago lo confirme se activan tus beneficios. Con pagos en efectivo puede demorar."
                  onAction={() => void checkAgain()}
                  title="Tu pago está siendo procesado"
                />
              ) : (
                <>
                  {premium.phase === 'failed' && (
                    <p className="mt-4 rounded-xl bg-danger-500/10 px-3 py-2 text-xs text-danger-300">
                      Tu último pago fue rechazado. Podés intentarlo de nuevo.
                    </p>
                  )}
                  <PlanPicker
                    disabled={redirecting}
                    onRetry={() => void refresh().catch(() => {})}
                    onSelect={setSelectedId}
                    plans={plans}
                    selectedId={selected?.id ?? null}
                    status={premium.status}
                  />
                  <button
                    aria-busy={redirecting || undefined}
                    className="press mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-mercadopago px-4 py-3.5 text-sm font-bold text-fg shadow-lg transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 disabled:cursor-wait disabled:opacity-80"
                    disabled={redirecting || !selected}
                    onClick={() => void pay()}
                    type="button"
                  >
                    {redirecting && <Spinner />}
                    {redirecting ? 'Redirigiendo a Mercado Pago...' : 'Pagar con Mercado Pago'}
                  </button>
                  <p className="mt-3 text-center text-[11px] text-fg-faint">
                    Pago seguro procesado por Mercado Pago
                  </p>
                </>
              )}
              <div className="mt-3 flex justify-center">
                <button
                  className="text-xs font-semibold text-fg-subtle hover:text-fg disabled:opacity-40"
                  disabled={redirecting}
                  onClick={onClose}
                  type="button"
                >
                  Ahora no
                </button>
              </div>
            </>
          )}
          {!redirecting && (
            <PremiumRenewalActions
              key={premium.subscription?.id ?? 'none'}
              onBusyChange={setCancelling}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

function BenefitGrid() {
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {PREMIUM_BENEFITS.map((benefit, index) => (
          <li
            className="animate-rise-in stagger-fast rounded-2xl border border-white/5 bg-white/[0.025] p-4 transition hover:-translate-y-0.5 hover:border-primary-400/20 hover:bg-primary-500/[0.04]"
            key={benefit.title}
            style={{ '--i': index } as CSSProperties}
          >
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-primary-500/10 text-primary-300">
              <Icon name={benefit.icon} />
            </span>
            <p className="text-sm font-bold">{benefit.title}</p>
            <p className="mt-1 text-xs leading-5 text-fg-subtle">{benefit.description}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-fg-faint">
        Los beneficios están disponibles mientras el plan esté activo.
      </p>
    </>
  );
}

interface PlanPickerProps {
  plans: PremiumPlan[];
  selectedId: string | null;
  onSelect: (planId: string) => void;
  status: 'loading' | 'ready' | 'error';
  disabled: boolean;
  onRetry: () => void;
}

function PlanPicker({ plans, selectedId, onSelect, status, disabled, onRetry }: PlanPickerProps) {
  const labelId = useId();
  return (
    <div className="mt-6">
      <p
        className="mb-3 text-center text-xs font-bold tracking-wider text-fg-subtle uppercase"
        id={labelId}
      >
        Elegí tu plan
      </p>
      {plans.length === 0 ? (
        status === 'error' ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-danger-400/20 bg-danger-500/5 p-4 text-sm">
            <span className="text-danger-300">No pudimos cargar los planes.</span>
            <Button onClick={onRetry} size="sm" variant="secondary">
              Reintentar
            </Button>
          </div>
        ) : (
          <div aria-busy="true" className="flex flex-wrap justify-center gap-3">
            {[0, 1].map((item) => (
              <span
                className="h-[104px] w-full max-w-72 animate-pulse rounded-2xl bg-white/[0.04] sm:flex-1 sm:basis-60"
                key={item}
              />
            ))}
          </div>
        )
      ) : (
        <div
          aria-labelledby={labelId}
          className="flex flex-wrap justify-center gap-3"
          role="radiogroup"
        >
          {plans.map((plan) => {
            const checked = plan.id === selectedId;
            const free = freeMonths(plan, plans);
            return (
              <button
                aria-checked={checked}
                className={cx(
                  'relative w-full max-w-72 rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed sm:flex-1 sm:basis-60',
                  checked
                    ? 'border-primary-400 bg-primary-500/10'
                    : 'border-white/5 bg-white/[0.025] hover:border-white/10',
                )}
                disabled={disabled}
                key={plan.id}
                onClick={() => onSelect(plan.id)}
                role="radio"
                type="button"
              >
                {free && (
                  <span className="absolute top-3 right-3 rounded-full bg-success-500/15 px-2 py-1 text-[9px] font-bold text-success-300">
                    {free === 1 ? '1 mes gratis' : `${free} meses gratis`}
                  </span>
                )}
                {checked && (
                  <span
                    className={cx(
                      'absolute right-3 grid h-6 w-6 animate-pop place-items-center rounded-full bg-primary-500 text-fg',
                      free ? 'bottom-3' : 'top-3',
                    )}
                  >
                    <Icon name="check" size={16} />
                  </span>
                )}
                <span className="block text-sm font-bold">{planTitle(plan)}</span>
                <span className="mt-3 block text-lg font-extrabold">{formatPlanPrice(plan)}</span>
                <span className="block text-[11px] text-fg-subtle">{planPeriod(plan)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface PendingNoticeProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  busy?: boolean;
}

function PendingNotice({ title, description, actionLabel, onAction, busy }: PendingNoticeProps) {
  return (
    <div
      className="mt-6 rounded-2xl border border-warning-400/20 bg-warning-500/5 p-4 animate-enter"
      role="status"
    >
      <p className="text-sm font-bold text-warning-300">{title}</p>
      <p className="mt-1 text-xs leading-5 text-fg-muted">{description}</p>
      <button
        aria-busy={busy || undefined}
        className="press mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-mercadopago px-4 py-3 text-sm font-bold text-fg transition hover:brightness-110 disabled:opacity-80"
        disabled={busy}
        onClick={onAction}
        type="button"
      >
        {busy && <Spinner />}
        {actionLabel}
      </button>
    </div>
  );
}

/** "¡Ya sos Premium!" con el plan y el vencimiento (lo comparte la ruta de retorno). */
export function PremiumActiveView({
  onClose,
  actionLabel = 'Empezar a disfrutar',
}: {
  onClose: () => void;
  actionLabel?: string;
}) {
  const { plan, validUntil } = usePremium();
  return (
    <div className="grid min-h-[440px] place-items-center text-center">
      <div className="w-full max-w-md">
        <span className="mx-auto grid h-24 w-24 animate-pop-slow place-items-center rounded-[30px] text-fg shadow-2xl shadow-premium-500/20 tone-premium-cta">
          <span className="animate-float">
            <Icon name="diamond" size={36} />
          </span>
        </span>
        <p className="mt-6 text-3xl font-extrabold">¡Ya sos Premium!</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-fg-muted">
          Tu cuenta ya tiene acceso a todos los beneficios de Discordia Premium.
        </p>
        <div className="mt-6 rounded-2xl border border-primary-400/20 bg-primary-500/5 p-4">
          <p className="text-[10px] font-bold tracking-wider text-primary-300 uppercase">
            Plan activo
          </p>
          <p className="mt-1 font-bold">{plan ? planSummary(plan) : 'Discordia Premium'}</p>
          {validUntil && (
            <p className="mt-1 text-xs text-fg-subtle">
              Vigente hasta el {formatPremiumDate(validUntil)}
            </p>
          )}
        </div>
        <button
          className="press mt-6 w-full rounded-xl py-3.5 text-sm font-bold text-fg shadow-lg shadow-premium-500/15 tone-premium-cta hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
          data-autofocus=""
          onClick={onClose}
          type="button"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

/** Pago rechazado o error: reintentar o volver a los planes. */
export function PremiumErrorView({
  message,
  onRetry,
  onBack,
  backLabel = 'Volver a los planes',
}: {
  message: string;
  onRetry: () => void;
  onBack: () => void;
  backLabel?: string;
}) {
  return (
    <div className="grid min-h-[440px] place-items-center text-center" role="alert">
      <div className="w-full max-w-md">
        <span className="mx-auto grid h-20 w-20 animate-shake place-items-center rounded-[26px] bg-danger-500/10 text-danger-400">
          <Icon name="x" size={28} />
        </span>
        <p className="mt-6 text-2xl font-extrabold">No se pudo completar el pago</p>
        <p className="mt-2 text-sm leading-6 text-fg-subtle">{message}</p>
        <button
          className="press mt-6 w-full rounded-xl bg-mercadopago py-3.5 text-sm font-bold text-fg transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
          data-autofocus=""
          onClick={onRetry}
          type="button"
        >
          Reintentar pago
        </button>
        <button
          className="mt-3 text-xs font-semibold text-fg-subtle hover:text-fg"
          onClick={onBack}
          type="button"
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}
