import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { usePremium } from '../features/premium/PremiumContext';
import { PremiumActiveView, PremiumErrorView } from '../features/premium/PremiumModal';
import type { PremiumSnapshot } from '../features/premium/premiumState';
import { HOME_PATH } from '../routes/paths';
import type { PremiumReturnKind } from '../routes/paths';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';

/** Lo que se muestra mientras se consulta: depende de por dónde volvió MP. */
const checkingCopy: Record<PremiumReturnKind, string> = {
  success: 'Mercado Pago nos devolvió a Discordia. Estamos esperando la confirmación del pago.',
  pending: 'Estamos consultando el estado de tu pago.',
  failure: 'Estamos revisando el resultado de la operación.',
};

type View =
  { kind: 'checking' } | { kind: 'done'; snapshot: PremiumSnapshot } | { kind: 'unreachable' };

/**
 * Vuelta desde Mercado Pago. Los parámetros de la URL (status, preapproval_id,
 * payment_id...) se ignoran a propósito: cualquiera los puede escribir. El
 * resultado sale de billing, que se entera por webhook; como el webhook puede
 * tardar unos segundos, se consulta con reintentos.
 */
export function PremiumReturnPage({ kind }: { kind: PremiumReturnKind }) {
  const premium = usePremium();
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ kind: 'checking' });
  const controller = useRef<AbortController | null>(null);
  const { pollUntilSettled } = premium;

  const check = useCallback(() => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setView({ kind: 'checking' });
    pollUntilSettled(current.signal).then(
      (snapshot) => {
        if (!current.signal.aborted) setView({ kind: 'done', snapshot });
      },
      () => {
        if (!current.signal.aborted) setView({ kind: 'unreachable' });
      },
    );
  }, [pollUntilSettled]);

  useEffect(() => {
    check();
    return () => controller.current?.abort();
  }, [check]);

  const goHome = () => navigate(HOME_PATH, { replace: true });

  let content;
  if (view.kind === 'checking') {
    content = (
      <div
        aria-busy="true"
        className="grid min-h-[360px] place-items-center text-center"
        role="status"
      >
        <div className="max-w-sm">
          <Spinner className="mx-auto h-10 w-10 border-[3px] text-primary-400" />
          <p className="mt-6 text-xl font-extrabold">Verificando tu pago...</p>
          <p className="mt-2 text-sm leading-6 text-fg-subtle">{checkingCopy[kind]}</p>
        </div>
      </div>
    );
  } else if (view.kind === 'unreachable') {
    content = (
      <PremiumErrorView
        backLabel="Volver a Discordia"
        message="No pudimos consultar el estado de tu pago. Si pagaste, no vuelvas a pagar: se va a activar solo cuando se confirme."
        onBack={goHome}
        onRetry={check}
      />
    );
  } else if (view.snapshot.phase === 'active') {
    content = <PremiumActiveView actionLabel="Ir a Discordia" onClose={goHome} />;
  } else if (view.snapshot.phase === 'pending') {
    content = (
      <div className="grid min-h-[360px] place-items-center text-center" role="status">
        <div className="w-full max-w-md">
          <span className="mx-auto grid h-20 w-20 animate-pop place-items-center rounded-[26px] bg-warning-500/10 text-warning-300">
            <Icon name="calendar" size={28} />
          </span>
          <p className="mt-6 text-2xl font-extrabold">Tu pago está siendo procesado</p>
          <p className="mt-2 text-sm leading-6 text-fg-subtle">
            Cuando Mercado Pago lo confirme se activan tus beneficios. Si elegiste un medio como el
            pago en efectivo puede demorar; no hace falta que vuelvas a pagar.
          </p>
          <div className="mt-6 grid gap-2">
            <Button onClick={check} size="lg">
              Volver a verificar
            </Button>
            <Button onClick={goHome} size="lg" variant="secondary">
              Volver a Discordia
            </Button>
          </div>
        </div>
      </div>
    );
  } else {
    // failed (rechazado) o inactive (no hay intento: se llegó a mano a la URL).
    content = (
      <PremiumErrorView
        backLabel="Volver a Discordia"
        message={
          view.snapshot.phase === 'failed'
            ? 'Mercado Pago no pudo procesar la operación. No se realizó ningún cargo.'
            : 'No encontramos un pago de Premium para tu cuenta.'
        }
        onBack={goHome}
        onRetry={premium.openPremium}
      />
    );
  }

  return (
    <div className="grid min-h-full place-items-center overflow-y-auto p-4">
      <section
        aria-label="Resultado del pago de Premium"
        className="w-full max-w-[560px] animate-card-in rounded-sheet border border-white/10 bg-surface-sunken p-6 shadow-2xl md:p-8"
        data-premium-return={kind}
      >
        {content}
      </section>
    </div>
  );
}
