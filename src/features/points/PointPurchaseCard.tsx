import { useId, useState } from 'react';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { credited, pointNumber, pointPrice, pointPurchaseMessage } from './pointStoreState';
import { recoverablePointOperation } from './usePointStore';
import type { PointOperation } from './usePointStore';

export function PointPurchaseCard({
  row,
  now,
  checkoutBusy,
  onCheck,
  onRetry,
  onContinue,
  onDismiss,
  archived = false,
}: {
  row: PointOperation;
  now: number;
  checkoutBusy: boolean;
  archived?: boolean;
  onCheck: () => void;
  onRetry: () => void;
  onContinue: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const panelId = useId();
  const p = row.purchase;
  const confirmed = !!p && credited(p);
  const review = p?.reviewRequired || p?.checkout?.status === 'REVIEW_REQUIRED';
  const pending =
    !confirmed && (!p || p.status === 'PENDING_PAYMENT' || p.status === 'PAYMENT_CONFIRMED');
  const checking = !!row.checking;
  const busy = checking || !!row.creating;
  const retryBlocked = (row.retryAt ?? 0) > now;
  return (
    <section
      aria-label={archived ? 'Compra guardada' : 'Estado de tu compra'}
      className={
        'mb-4 flex items-start gap-3 rounded-xl border p-3 ' +
        (confirmed && !review
          ? 'border-success-500/30 bg-success-500/10'
          : pending
            ? 'border-warning-500/30 bg-warning-500/5'
            : 'border-primary-400/30 bg-surface-sunken')
      }
    >
      <Icon
        name={confirmed && !review ? 'check' : pending ? 'clock' : 'coins'}
        className={
          'mt-0.5 shrink-0 ' + (confirmed && !review ? 'text-success-300' : 'text-warning-300')
        }
      />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-bold">
          {pending && !review ? (
            <button
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((v) => !v)}
              className="flex w-full items-center justify-between gap-3 rounded text-left focus-visible:outline-2 focus-visible:outline-primary-300"
            >
              <span>
                <span className="block text-warning-300">Compra pendiente</span>
                <span className="mt-1 block font-normal text-fg-subtle">
                  {p ? (
                    <>
                      {p.packageName} · {pointNumber(p.points)} puntos ·{' '}
                      {pointPrice(p.amountMinor, p.currency)}
                    </>
                  ) : (
                    'Los detalles de tu compra todavía no están disponibles.'
                  )}
                </span>
              </span>
              <Icon
                name="chevron"
                size={16}
                className={expanded ? 'shrink-0 rotate-180' : 'shrink-0'}
              />
            </button>
          ) : review ? (
            'Tu compra necesita revisión'
          ) : confirmed ? (
            '¡Compra exitosa!'
          ) : (
            (p?.packageName ?? 'Tu compra')
          )}
        </h2>
        <div id={panelId} hidden={pending && !review && !expanded}>
          <p className="mt-1 text-sm text-fg-subtle" role="status">
            {confirmed && !review && p
              ? pointNumber(p.points) + ' puntos acreditados en tu cuenta.'
              : p
                ? pointPurchaseMessage(p)
                : 'Tu compra está guardada. Reintentá esta operación para recuperar el resultado sin iniciar otra compra.'}
          </p>
          {row.error && (
            <p role="alert" className="mt-2 text-sm text-warning-300">
              {row.error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {row.intent.purchaseId && !confirmed && (
              <Button
                size="sm"
                variant="secondary"
                className="transform-none!"
                disabled={busy || retryBlocked}
                aria-busy={checking || undefined}
                icon={
                  <Icon
                    name="refresh"
                    size={16}
                    className={checking ? 'animate-spin motion-reduce:animate-none' : undefined}
                  />
                }
                onClick={onCheck}
              >
                Consultar estado
              </Button>
            )}
            {!confirmed && (p?.checkout?.checkoutUrl || recoverablePointOperation(row)) && (
              <Button
                size="sm"
                className="transform-none!"
                disabled={busy || checkoutBusy || retryBlocked}
                aria-busy={row.creating || undefined}
                icon={
                  <Icon
                    name="refresh"
                    size={16}
                    className={row.creating ? 'animate-spin motion-reduce:animate-none' : undefined}
                  />
                }
                onClick={p?.checkout?.checkoutUrl ? onContinue : onRetry}
              >
                {p?.checkout?.checkoutUrl ? 'Continuar en Mercado Pago' : 'Retomar pago'}
              </Button>
            )}
            {pending && p && !p.checkout?.checkoutUrl && !recoverablePointOperation(row) && (
              <Button size="sm" disabled icon={<Icon name="refresh" size={16} />}>
                Continuar en Mercado Pago
              </Button>
            )}
          </div>
        </div>
      </div>
      {!archived && (!pending || row.intent.purchaseId) && (
        <Button
          size="sm"
          variant="secondary"
          aria-label="Cerrar aviso de compra"
          onClick={onDismiss}
        >
          <Icon name="x" size={16} />
        </Button>
      )}
    </section>
  );
}
