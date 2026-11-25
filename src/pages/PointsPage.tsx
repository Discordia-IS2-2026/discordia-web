import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@discordia/core';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { usePointStore } from '../features/points/usePointStore';
import {
  canStartAnother,
  pointNumber,
  pointPrice,
  pointPurchaseMessage,
} from '../features/points/pointStoreState';

const goToCheckout = (url: string) => window.location.assign(url);
export function PointsPage({
  returning = false,
  navigateTo = goToCheckout,
  pollDelay = 3000,
}: {
  returning?: boolean;
  navigateTo?: (url: string) => void;
  pollDelay?: number;
}) {
  const { user } = useAuth();
  return user ? (
    <PointStore
      key={user.id}
      actor={user.id}
      navigateTo={navigateTo}
      returning={returning}
      pollDelay={pollDelay}
    />
  ) : null;
}
function PointStore({
  actor,
  navigateTo,
  returning,
  pollDelay,
}: {
  actor: string;
  navigateTo: (url: string) => void;
  returning: boolean;
  pollDelay: number;
}) {
  const store = usePointStore(actor, navigateTo);
  const { check } = store;
  const [polling, setPolling] = useState(false);
  const [pollRun, setPollRun] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (store.retryAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [store.retryAt]);
  useEffect(() => {
    if (!returning || !store.intent?.purchaseId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let wake: (() => void) | undefined;
    const run = async () => {
      setPolling(true);
      for (let attempt = 0; attempt < 8 && !stopped; attempt++) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, attempt === 0 ? 0 : pollDelay);
        });
        if (stopped) break;
        const result = await check();
        if (!result || canStartAnother(result) || result.reviewRequired) break;
      }
      if (!stopped) setPolling(false);
    };
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      wake?.();
    };
  }, [returning, store.intent?.purchaseId, check, pollDelay, pollRun]);
  const verify = useCallback(() => {
    if (returning) setPollRun((n) => n + 1);
    else void check();
  }, [returning, check]);
  const labels: Record<string, string> = {
    POINT_PURCHASE: 'Compra de puntos',
    BOOST_PURCHASE: 'Compra de boost',
    EMOJI_PURCHASE: 'Compra de emoji',
    PREMIUM_REWARD: 'Recompensa Premium',
    COMPENSATION: 'Ajuste de puntos',
  };
  return (
    <section
      aria-label="Tienda de puntos"
      className="mx-auto min-h-0 w-full max-w-5xl flex-1 overflow-y-auto p-4 text-fg md:p-8"
    >
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-fg-subtle">Discordia</p>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold">
            <Icon name="gift" />
            Tienda de puntos
          </h1>
        </div>
        <Link className="text-sm text-primary-300 underline" to="/app">
          Volver a Discordia
        </Link>
      </header>
      <section
        aria-label="Tu saldo"
        className="mb-6 rounded-sheet border border-white/10 bg-surface-sunken p-5"
      >
        <p className="text-sm text-fg-subtle">Tus puntos</p>
        <p className="text-3xl font-extrabold" aria-live="polite">
          {store.wallet
            ? pointNumber(store.wallet.balance)
            : store.loading
              ? 'Consultando…'
              : 'Saldo no disponible'}
        </p>
        <Button
          className="mt-3"
          disabled={store.loading}
          onClick={() => void store.refresh()}
          variant="secondary"
        >
          Actualizar saldo e historial
        </Button>
      </section>
      {returning && (
        <p className="mb-4 text-sm text-fg-subtle">
          Volviste de Mercado Pago. Solo Billing puede confirmar el pago y la acreditación.
        </p>
      )}
      {store.readErrors.map((message) => (
        <p key={message} className="mb-2 text-sm text-warning-300" role="alert">
          {message}{' '}
          <button className="underline" onClick={() => void store.refresh()}>
            Reintentar consulta
          </button>
        </p>
      ))}
      {store.error && (
        <p
          className="mb-4 rounded-xl border border-warning-500/30 p-3 text-sm text-warning-300"
          role="alert"
        >
          {store.error}
        </p>
      )}
      {store.retryAt > now && (
        <p role="status" className="mb-3 text-sm text-fg-subtle">
          Podés reintentar en {Math.ceil((store.retryAt - now) / 1000)} segundos.
        </p>
      )}
      {store.intent && (
        <section
          aria-label="Estado de tu compra"
          className="mb-6 rounded-sheet border border-primary-400/30 bg-surface-sunken p-5"
        >
          <h2 className="font-bold">{store.purchase?.packageName ?? 'Tu compra en curso'}</h2>
          <p className="my-3 text-sm text-fg-subtle" role="status">
            {store.purchase
              ? pointPurchaseMessage(store.purchase)
              : 'Conservamos el intento de compra. Recuperalo con la misma clave antes de iniciar otro pago.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {store.intent.purchaseId && (
              <Button loading={store.busy || polling} onClick={verify} variant="secondary">
                Consultar estado de compra
              </Button>
            )}
            {(!store.purchase ||
              (store.purchase.status === 'PENDING_PAYMENT' &&
                !store.purchase.reviewRequired &&
                !['REJECTED', 'REVIEW_REQUIRED', 'EXPIRED'].includes(
                  store.purchase.checkout?.status ?? '',
                ))) && (
              <Button
                disabled={store.retryAt > now || polling}
                loading={store.busy}
                onClick={() => void store.buy(store.intent!.packageId)}
              >
                {store.purchase?.checkout?.checkoutUrl
                  ? 'Continuar en Mercado Pago'
                  : 'Recuperar checkout'}
              </Button>
            )}
            {(store.expiredAttempt || (store.purchase && canStartAnother(store.purchase))) && (
              <Button
                disabled={store.busy || polling}
                onClick={store.newPurchase}
                variant="secondary"
              >
                Comprar otro paquete
              </Button>
            )}
          </div>
        </section>
      )}
      {returning && !store.intent && !store.loading && (
        <p className="mb-4 text-sm text-warning-300" role="status">
          No encontramos una compra guardada para esta cuenta. Si ya pagaste, no repitas el pago:
          actualizá el saldo o contactá soporte.
        </p>
      )}
      <section aria-labelledby="point-packages-title">
        <h2 className="mb-4 text-lg font-bold" id="point-packages-title">
          Elegí tu paquete
        </h2>
        {store.loading && store.packages.length === 0 ? (
          <div role="status">
            <Spinner /> Consultando paquetes…
          </div>
        ) : !store.packages.length && !store.readErrors.length ? (
          <p className="text-fg-subtle">No hay paquetes disponibles por el momento.</p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {store.packages.map((pack) => (
            <article
              key={pack.id}
              className="flex flex-col gap-3 rounded-sheet border border-white/10 bg-surface-sunken p-5"
            >
              <h3 className="break-words font-bold">{pack.name}</h3>
              <p className="text-xl font-extrabold">{pointNumber(pack.points)} puntos</p>
              <p className="text-fg-subtle">{pointPrice(pack.amountMinor, pack.currency)}</p>
              <Button
                className="mt-auto"
                disabled={
                  Boolean(store.intent) ||
                  store.busy ||
                  store.retryAt > now ||
                  store.loading ||
                  Boolean(store.error && !store.intent)
                }
                onClick={() => void store.buy(pack.id)}
              >
                Comprar {pack.name}
              </Button>
            </article>
          ))}
        </div>
        <p className="mt-3 text-xs text-fg-subtle">
          El pago se completa en Mercado Pago. Los puntos se acreditan únicamente después de la
          verificación del pago.
        </p>
      </section>
      <section
        aria-labelledby="point-movements-title"
        className="mt-8 rounded-sheet border border-white/10 bg-surface-sunken p-5"
      >
        <h2 className="mb-4 text-lg font-bold" id="point-movements-title">
          Movimientos
        </h2>
        {!store.movements.length &&
          !store.loading &&
          !store.readErrors.some((e) => e.includes('movimientos')) && (
            <p className="text-sm text-fg-subtle">Todavía no tenés movimientos.</p>
          )}
        <ul className="divide-y divide-white/10">
          {store.movements.map((m) => (
            <li key={m.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <div>
                <p>{labels[m.type] ?? 'Movimiento de puntos'}</p>
                <time className="text-xs text-fg-subtle" dateTime={m.createdAt}>
                  {new Date(m.createdAt).toLocaleString('es-AR')}
                </time>
              </div>
              <div className="text-right">
                <p>
                  {BigInt(m.delta) > 0n ? '+' : ''}
                  {pointNumber(m.delta)} puntos
                </p>
                <p className="text-xs text-fg-subtle">Saldo: {pointNumber(m.balanceAfter)}</p>
              </div>
            </li>
          ))}
        </ul>
        {store.cursor && (
          <Button
            className="mt-3"
            disabled={store.loading}
            loading={store.paging}
            onClick={() => void store.more()}
            variant="secondary"
          >
            Cargar más movimientos
          </Button>
        )}
      </section>
    </section>
  );
}
