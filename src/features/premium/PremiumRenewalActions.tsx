import { useId, useRef, useState } from 'react';

import type { PremiumCancellationResult } from '../../services/types';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { usePremium } from './PremiumContext';
import { formatPremiumDate } from './premiumFormat';

export function PremiumRenewalActions({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const premium = usePremium();
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PremiumCancellationResult | null>(null);
  const inFlight = useRef(false);
  const key = useRef<string | null>(null);
  const subscription = premium.subscription;
  if (!subscription) return null;
  const operation = result?.cancellation ?? subscription.cancellation;
  const canceled =
    operation?.status === 'CONFIRMED' ||
    subscription.renewalStatus === 'CANCELED' ||
    subscription.status === 'CANCELED';
  const pending =
    operation?.status === 'PENDING_VERIFICATION' || operation?.status === 'REVIEW_REQUIRED';
  const eligible = ['PENDING', 'ACTIVE', 'PAUSED'].includes(subscription.status);
  if (!canceled && !pending && !eligible) return null;

  async function cancel() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    onBusyChange(true);
    setError(null);
    key.current ??= `cancel-premium-${crypto.randomUUID()}`;
    try {
      setResult(await premium.cancelRenewal(key.current));
      setConfirming(false);
    } catch {
      setError(
        'No pudimos confirmar la cancelación. Consultá el estado antes de volver a intentarlo; tus períodos pagados se conservan.',
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <section
      aria-label="Renovación de Premium"
      className="mt-6 border-t border-white/10 pt-5 text-center text-sm"
    >
      <p className="font-semibold">Renovación de Premium</p>
      {canceled ? (
        <p role="status" className="mx-auto mt-3 max-w-md text-fg-subtle">
          La renovación está cancelada.
          {premium.validUntil
            ? ` Conservás Premium hasta el ${formatPremiumDate(premium.validUntil)}.`
            : ''}
        </p>
      ) : pending ? (
        <p role="status" className="mx-auto mt-3 max-w-md text-fg-subtle">
          Estamos verificando la cancelación con Mercado Pago. Todavía no está confirmada.
        </p>
      ) : (
        <>
          <p className="mx-auto mt-3 max-w-md text-fg-subtle">
            Podés cancelar futuros cobros sin perder el tiempo que ya pagaste.
          </p>
          <Button
            className="mt-4 max-w-full"
            onClick={() => setConfirming(true)}
            variant="secondary"
          >
            Cancelar renovación
          </Button>
        </>
      )}
      {(pending || error) && (
        <Button
          className="mt-4 max-w-full"
          disabled={busy}
          onClick={() => {
            if (inFlight.current) return;
            inFlight.current = true;
            setBusy(true);
            onBusyChange(true);
            premium
              .refresh()
              .then(
                () => {
                  setResult(null);
                  setError(null);
                },
                () => setError('No pudimos actualizar el estado. Probá de nuevo.'),
              )
              .finally(() => {
                inFlight.current = false;
                setBusy(false);
                onBusyChange(false);
              });
          }}
          variant="secondary"
        >
          Actualizar estado
        </Button>
      )}
      {error && !confirming && (
        <p role="alert" className="mx-auto mt-3 max-w-md text-danger-300">
          {error}
        </p>
      )}
      {confirming && (
        <Modal
          busy={busy}
          className="text-left"
          dismissible={false}
          labelledBy={titleId}
          onClose={() => setConfirming(false)}
        >
          <h2 className="text-lg font-semibold text-fg" id={titleId}>
            ¿Cancelar la renovación de Premium?
          </h2>
          <p className="mt-3 text-sm text-fg-subtle">
            Se cancelan las futuras renovaciones. Conservás los períodos pagados. Un cobro que ya
            esté en curso podría finalizar.
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger-300">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button disabled={busy} onClick={() => setConfirming(false)} variant="secondary">
              Volver
            </Button>
            <Button loading={busy} onClick={() => void cancel()} variant="danger">
              Confirmar cancelación
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
