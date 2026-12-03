import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@discordia/core';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { usePointStore } from '../features/points/usePointStore';
import {
  canStartAnother,
  credited,
  dismissPendingPointNotice,
  isPendingPointNoticeDismissed,
  pointPackageBonus,
  pointNumber,
  pointPrice,
  pointPurchaseMessage,
} from '../features/points/pointStoreState';

export function PointsPage({
  returning = false,
  navigateTo,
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
  navigateTo?: (url: string) => void;
  returning: boolean;
  pollDelay: number;
}) {
  const store = usePointStore(actor, navigateTo);
  const { check } = store;
  const [polling, setPolling] = useState(false);
  const [pollRun, setPollRun] = useState(0);
  const [dismissedNotice, setDismissedNotice] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [pendingExpanded, setPendingExpanded] = useState(true);
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [dismissedPendingId, setDismissedPendingId] = useState<string | null>(null);
  const [noticeStorageError, setNoticeStorageError] = useState<string | null>(null);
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
  const currentPurchase = store.purchase?.id === store.intent?.purchaseId ? store.purchase : null;
  const confirmed = currentPurchase ? credited(currentPurchase) : false;
  const needsReview = Boolean(
    currentPurchase?.reviewRequired || currentPurchase?.checkout?.status === 'REVIEW_REQUIRED',
  );
  const completed = currentPurchase ? canStartAnother(currentPurchase) : false;
  const pendingPurchase = Boolean(store.intent && !completed && !needsReview);
  const pendingId = store.intent?.purchaseId;
  const pendingDismissed = Boolean(
    pendingPurchase &&
    pendingId &&
    (dismissedPendingId === pendingId || isPendingPointNoticeDismissed(actor, pendingId)),
  );
  const pendingDetailsExpanded = pendingDismissed ? archivedExpanded : pendingExpanded;
  const dismissNotice = () => {
    if (!pendingPurchase) {
      setDismissedNotice(noticeKey ?? null);
      return;
    }
    if (!pendingId) return;
    try {
      dismissPendingPointNotice(actor, pendingId);
      setDismissedPendingId(pendingId);
      setArchivedExpanded(false);
      setNoticeStorageError(null);
    } catch {
      setNoticeStorageError('No pudimos guardar tu preferencia. El aviso sigue visible.');
    }
  };
  const recoverableCheckout = Boolean(
    currentPurchase?.status === 'PENDING_PAYMENT' &&
    !needsReview &&
    (!currentPurchase.checkout ||
      ['PREPARED', 'CREATING', 'UNCERTAIN'].includes(currentPurchase.checkout.status)),
  );
  const noticeKey = store.purchase
    ? `${store.purchase.id}:${store.purchase.status}:${store.purchase.creditedAt}:${store.purchase.reviewRequired}:${store.purchase.checkout?.status}`
    : store.intent?.key;
  const packages = [...store.packages].sort((a, b) =>
    BigInt(a.amountMinor) < BigInt(b.amountMinor)
      ? -1
      : BigInt(a.amountMinor) > BigInt(b.amountMinor)
        ? 1
        : 0,
  );
  const basePackage = packages.find(
    (pack) => BigInt(pack.points) > 0n && BigInt(pack.amountMinor) > 0n,
  );
  const movements = [...store.movements].sort((a, b) =>
    BigInt(a.version) > BigInt(b.version) ? -1 : BigInt(a.version) < BigInt(b.version) ? 1 : 0,
  );
  return (
    <section
      aria-label="Tienda de puntos"
      className="min-h-0 w-full min-w-0 max-w-5xl flex-1 self-center overflow-y-auto p-4 text-fg [scrollbar-gutter:stable_both-edges] md:p-8"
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
        aria-busy={store.loading}
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-sheet border border-white/10 bg-surface-sunken px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="rounded-xl bg-primary-500/10 p-2.5 text-primary-300">
            <Icon name="coins" size={24} />
          </span>
          <div>
            <p className="text-xs text-fg-subtle">Tus puntos</p>
            <p className="min-h-8 text-2xl font-extrabold tabular-nums" aria-live="polite">
              {store.wallet
                ? pointNumber(store.wallet.balance)
                : store.loading
                  ? 'Consultando…'
                  : 'Saldo no disponible'}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          disabled={store.loading}
          icon={
            <Icon
              name="refresh"
              size={16}
              className={store.loading ? 'animate-spin motion-reduce:animate-none' : undefined}
            />
          }
          onClick={() => void store.refresh()}
          variant="secondary"
        >
          Actualizar
        </Button>
      </section>
      {returning && !confirmed && (
        <p className="mb-4 text-sm text-fg-subtle">
          Estamos consultando tu compra. Los puntos aparecerán cuando se confirme el pago.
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
      {noticeStorageError && (
        <p role="alert" className="mb-3 text-xs text-fg-subtle">
          {noticeStorageError}
        </p>
      )}
      {store.intent && (pendingPurchase || dismissedNotice !== noticeKey) && (
        <section
          aria-label={pendingDismissed ? 'Compras pendientes' : 'Estado de tu compra'}
          className={`mb-5 flex items-start gap-3 rounded-xl border p-3 ${pendingPurchase ? 'border-warning-500/30 bg-warning-500/5' : confirmed && !needsReview ? 'border-success-500/30 bg-success-500/10' : 'border-primary-400/30 bg-surface-sunken'}`}
        >
          <Icon
            name={pendingPurchase ? 'clock' : confirmed && !needsReview ? 'check' : 'coins'}
            className={
              pendingPurchase
                ? 'mt-0.5 shrink-0 text-warning-300'
                : confirmed && !needsReview
                  ? 'mt-0.5 shrink-0 text-success-300'
                  : 'mt-0.5 shrink-0 text-primary-300'
            }
          />
          <div className="min-w-0 flex-1">
            {pendingPurchase && (
              <h2>
                <button
                  className="flex w-full items-center justify-between gap-3 rounded text-left text-sm focus-visible:outline-2 focus-visible:outline-primary-300"
                  aria-expanded={pendingDetailsExpanded}
                  aria-controls="pending-purchase-actions"
                  onClick={() =>
                    pendingDismissed
                      ? setArchivedExpanded((expanded) => !expanded)
                      : setPendingExpanded((expanded) => !expanded)
                  }
                >
                  <span>
                    <span className="block font-bold text-warning-300">
                      {pendingDismissed ? 'Compras pendientes' : 'Compra pendiente'}
                    </span>
                    {(!pendingDismissed || archivedExpanded) && (
                      <span className="mt-1 block text-fg-subtle">
                        {currentPurchase ? (
                          <>
                            {currentPurchase.packageName} · {pointNumber(currentPurchase.points)}{' '}
                            puntos
                            {' · '}
                            {pointPrice(currentPurchase.amountMinor, currentPurchase.currency)}
                          </>
                        ) : (
                          'Los detalles de tu compra todavía no están disponibles.'
                        )}
                      </span>
                    )}
                  </span>
                  <Icon
                    name="chevron"
                    size={16}
                    className={pendingDetailsExpanded ? 'shrink-0 rotate-180' : 'shrink-0'}
                  />
                </button>
              </h2>
            )}
            <div id="pending-purchase-actions" hidden={pendingPurchase && !pendingDetailsExpanded}>
              {!pendingPurchase && (
                <h2 className="text-sm font-bold">
                  {needsReview
                    ? 'Tu compra necesita revisión'
                    : confirmed
                      ? '¡Compra exitosa!'
                      : (store.purchase?.packageName ?? 'Tu compra en curso')}
                </h2>
              )}
              <p className="mt-1 text-sm text-fg-subtle" role="status">
                {confirmed && !needsReview && store.purchase
                  ? `${pointNumber(store.purchase.points)} puntos acreditados en tu cuenta.`
                  : store.purchase
                    ? pointPurchaseMessage(store.purchase)
                    : 'Tu compra está guardada. Podés continuar el mismo pago sin iniciar otra compra.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {store.intent.purchaseId && !confirmed && (
                  <Button
                    size="sm"
                    className="transform-none!"
                    disabled={store.busy || polling || store.retryAt > now}
                    aria-busy={store.checkingPurchase || polling || undefined}
                    icon={
                      <Icon
                        name="refresh"
                        size={16}
                        className={
                          store.checkingPurchase || polling
                            ? 'animate-spin motion-reduce:animate-none'
                            : undefined
                        }
                      />
                    }
                    onClick={verify}
                    variant="secondary"
                  >
                    Consultar estado
                  </Button>
                )}
                {(!currentPurchase ||
                  recoverableCheckout ||
                  (currentPurchase.status === 'PENDING_PAYMENT' &&
                    Boolean(currentPurchase.checkout?.checkoutUrl) &&
                    !currentPurchase.reviewRequired &&
                    !['REJECTED', 'REVIEW_REQUIRED', 'EXPIRED'].includes(
                      currentPurchase.checkout?.status ?? '',
                    ))) && (
                  <Button
                    size="sm"
                    className="transform-none!"
                    disabled={store.retryAt > now || polling || store.busy}
                    aria-busy={store.creatingCheckout || undefined}
                    icon={
                      <Icon
                        name="refresh"
                        size={16}
                        className={
                          store.creatingCheckout
                            ? 'animate-spin motion-reduce:animate-none'
                            : undefined
                        }
                      />
                    }
                    onClick={() =>
                      currentPurchase?.checkout?.checkoutUrl
                        ? store.continuePayment()
                        : void store.buy(store.intent!.packageId)
                    }
                  >
                    {currentPurchase?.checkout?.checkoutUrl
                      ? 'Continuar en Mercado Pago'
                      : 'Retomar pago'}
                  </Button>
                )}
                {pendingPurchase &&
                  currentPurchase &&
                  !currentPurchase.checkout?.checkoutUrl &&
                  !recoverableCheckout && (
                    <Button size="sm" disabled icon={<Icon name="refresh" size={16} />}>
                      Continuar en Mercado Pago
                    </Button>
                  )}
                {!confirmed && (store.expiredAttempt || completed) && (
                  <Button
                    size="sm"
                    disabled={store.busy || polling}
                    onClick={store.newPurchase}
                    variant="secondary"
                  >
                    Comprar otro paquete
                  </Button>
                )}
              </div>
            </div>
          </div>
          {(!pendingPurchase || (pendingId && !pendingDismissed)) && (
            <Button
              size="sm"
              variant="secondary"
              aria-label="Cerrar aviso de compra"
              onClick={dismissNotice}
            >
              <Icon name="x" size={16} />
            </Button>
          )}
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
          {packages.map((pack, index) => {
            const bonus = basePackage ? pointPackageBonus(pack, basePackage) : null;
            return (
              <article
                key={pack.id}
                className="flex flex-col gap-4 rounded-sheet border border-white/10 bg-surface-sunken p-5 transition-colors hover:border-primary-400/40"
              >
                <h3 className="break-words text-sm font-bold text-fg-subtle">{pack.name}</h3>
                <div aria-hidden="true" className="flex h-12 items-end gap-0.5 text-primary-300">
                  {Array.from({ length: Math.min(index + 1, 4) }, (_, coin) => (
                    <Icon key={coin} name="coins" size={24 + coin * 4} />
                  ))}
                </div>
                <div>
                  <p className="text-3xl font-extrabold tabular-nums">{pointNumber(pack.points)}</p>
                  <p className="text-xs text-fg-subtle">puntos</p>
                </div>
                <p className="min-h-5 text-xs font-bold text-success-300">
                  {bonus ? (
                    `+${pointNumber(bonus)} % de puntos extra`
                  ) : (
                    <span className="text-fg-subtle">
                      Tarifa {pack.id === basePackage?.id ? 'básica' : 'del paquete'}
                    </span>
                  )}
                </p>
                <p className="text-lg font-bold tabular-nums">
                  {pointPrice(pack.amountMinor, pack.currency)}
                </p>
                <Button
                  className="relative mt-auto transform-none!"
                  aria-busy={
                    (store.creatingCheckout && store.intent?.packageId === pack.id) || undefined
                  }
                  disabled={
                    (Boolean(store.intent) && !completed) ||
                    store.busy ||
                    store.retryAt > now ||
                    Boolean(store.error && !store.intent && !store.checkoutWindowError)
                  }
                  onClick={() => void store.buy(pack.id)}
                  aria-label={`Comprar ${pack.name}`}
                >
                  Comprar
                  {store.creatingCheckout && store.intent?.packageId === pack.id && (
                    <Spinner className="absolute right-2" />
                  )}
                </Button>
              </article>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-fg-subtle">
          El pago se completa en Mercado Pago. Los puntos se acreditan únicamente después de la
          verificación del pago.
        </p>
      </section>
      <section
        aria-labelledby="point-movements-title"
        className="mt-6 rounded-sheet border border-white/10 bg-surface-sunken"
      >
        <h2 className="text-lg font-bold">
          <button
            type="button"
            id="point-movements-title"
            aria-expanded={historyExpanded}
            aria-controls="point-movements-panel"
            className="flex w-full items-center justify-between gap-3 rounded-sheet p-4 text-left transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
            onClick={() => setHistoryExpanded((expanded) => !expanded)}
          >
            <span className="flex items-center gap-2">
              <Icon name="history" className="shrink-0 text-fg-subtle" />
              Historial de movimientos
            </span>
            <Icon
              name="chevron"
              className={`shrink-0 transition-transform motion-reduce:transition-none ${historyExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </h2>
        <div
          id="point-movements-panel"
          hidden={!historyExpanded}
          className="max-h-[400px] overflow-y-auto px-4 pb-4 [scrollbar-gutter:stable]"
        >
          {store.cursor && (
            <p className="mb-3 text-xs text-fg-subtle">
              Los más recientes de los movimientos cargados aparecen primero. Cargá más para
              consultar el resto del historial.
            </p>
          )}
          {!store.movements.length &&
            !store.loading &&
            !store.readErrors.some((e) => e.includes('movimientos')) && (
              <p className="text-sm text-fg-subtle">Todavía no tenés movimientos.</p>
            )}
          <ul className="divide-y divide-white/10">
            {movements.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 shrink-0 text-fg-subtle">
                    <Icon
                      name={
                        m.type === 'POINT_PURCHASE'
                          ? 'coins'
                          : m.type === 'BOOST_PURCHASE'
                            ? 'sparkles'
                            : m.type === 'EMOJI_PURCHASE'
                              ? 'smile'
                              : m.type === 'PREMIUM_REWARD'
                                ? 'gift'
                                : 'settings'
                      }
                      size={18}
                    />
                  </span>
                  <div>
                    <p className="font-semibold">{labels[m.type] ?? 'Movimiento de puntos'}</p>
                    <time className="text-xs text-fg-subtle" dateTime={m.createdAt}>
                      {new Date(m.createdAt).toLocaleDateString('es-AR', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}{' '}
                      ·{' '}
                      {new Date(m.createdAt).toLocaleTimeString('es-AR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p
                    className={`font-bold ${BigInt(m.delta) > 0n ? 'text-success-300' : 'text-danger-300'}`}
                  >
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
        </div>
      </section>
    </section>
  );
}
