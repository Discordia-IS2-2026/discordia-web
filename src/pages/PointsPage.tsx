import { useEffect, useState } from 'react';
import { useAuth } from '@discordia/core';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { usePointStore } from '../features/points/usePointStore';
import { PointPurchaseCard } from '../features/points/PointPurchaseCard';
import {
  credited,
  dismissPendingPointNotice,
  isPendingPointNoticeDismissed,
  pointPackageBonus,
  pointNumber,
  pointPrice,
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
  const { checkNext, checkAll, refresh } = store;
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [dismissedNotices, setDismissedNotices] = useState<Set<string>>(new Set());
  const [dismissedPendingIds, setDismissedPendingIds] = useState<Set<string>>(new Set());
  const [noticeStorageError, setNoticeStorageError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const prefix = `discordia.points.dismissed-pending.v1:${encodeURIComponent(actor)}:`;
    const syncDismissal = (event: StorageEvent) => {
      if (event.key === null) setDismissedPendingIds(new Set());
      else if (event.key.startsWith(prefix)) {
        const id = event.key.slice(prefix.length);
        setDismissedPendingIds((old) => {
          const next = new Set(old);
          if (isPendingPointNoticeDismissed(actor, id)) next.add(id);
          else next.delete(id);
          return next;
        });
      }
    };
    window.addEventListener('storage', syncDismissal);
    return () => window.removeEventListener('storage', syncDismissal);
  }, [actor]);
  useEffect(() => {
    if (store.retryAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [store.retryAt]);
  useEffect(() => {
    if (!returning) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let wake: (() => void) | undefined;
    void (async () => {
      await checkAll();
      for (let attempt = 0; attempt < 8 && !stopped; attempt++) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, attempt === 0 ? 0 : pollDelay);
        });
        if (stopped) break;
        const result = await checkNext();
        if (!result) break;
        if (credited(result)) void refresh();
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      wake?.();
    };
  }, [returning, checkNext, checkAll, pollDelay, refresh]);
  const noticeKey = (row: (typeof store.operations)[number]) =>
    row.intent.key +
    ':' +
    row.purchase?.status +
    ':' +
    row.purchase?.creditedAt +
    ':' +
    row.purchase?.reviewRequired +
    ':' +
    row.purchase?.checkout?.status;
  const isArchived = (row: (typeof store.operations)[number]) =>
    Boolean(
      row.intent.purchaseId &&
      (!row.purchase ||
        row.purchase.status === 'PENDING_PAYMENT' ||
        (row.purchase.status === 'PAYMENT_CONFIRMED' && !credited(row.purchase))) &&
      !row.purchase?.reviewRequired &&
      row.purchase?.checkout?.status !== 'REVIEW_REQUIRED' &&
      (dismissedPendingIds.has(row.intent.purchaseId) ||
        isPendingPointNoticeDismissed(actor, row.intent.purchaseId)),
    );
  const archived = store.operations.filter(isArchived);
  const dismissNotice = (row: (typeof store.operations)[number]) => {
    if (
      row.intent.purchaseId &&
      (!row.purchase ||
        row.purchase.status === 'PENDING_PAYMENT' ||
        (row.purchase.status === 'PAYMENT_CONFIRMED' && !credited(row.purchase)))
    ) {
      try {
        dismissPendingPointNotice(actor, row.intent.purchaseId);
        setDismissedPendingIds((old) => new Set([...old, row.intent.purchaseId!]));
        setArchivedExpanded(false);
        setNoticeStorageError(null);
      } catch {
        setNoticeStorageError('No pudimos guardar tu preferencia. El aviso sigue visible.');
      }
    } else setDismissedNotices((old) => new Set([...old, noticeKey(row)]));
  };
  const card = (row: (typeof store.operations)[number], hidden = false) => (
    <PointPurchaseCard
      key={row.intent.key}
      row={{ ...row, retryAt: Math.max(row.retryAt ?? 0, store.retryAt) }}
      now={now}
      archived={hidden}
      checkoutBusy={store.creatingKey !== null}
      onCheck={() => {
        void store.check(row.intent.key).then((result) => {
          if (result && credited(result)) void store.refresh();
        });
      }}
      onRetry={() => void store.retry(row.intent.key)}
      onContinue={() => store.continuePayment(row.intent.key)}
      onDismiss={() => dismissNotice(row)}
    />
  );
  const labels: Record<string, string> = {
    POINT_PURCHASE: 'Compra de puntos',
    BOOST_PURCHASE: 'Compra de boost',
    EMOJI_PURCHASE: 'Compra de emoji',
    PREMIUM_REWARD: 'Recompensa Premium',
    COMPENSATION: 'Ajuste de puntos',
  };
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
      className="min-h-0 w-full min-w-0 flex-1 overflow-y-auto text-fg [scrollbar-gutter:stable_both-edges]"
    >
      <div className="mx-auto w-full min-w-0 max-w-5xl p-4 md:p-8">
        <header className="mb-6">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold">
            <Icon name="gift" />
            Tienda de puntos
          </h1>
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
        {returning && !store.operations.some((row) => row.purchase && credited(row.purchase)) && (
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
        {store.purchasesError && (
          <p className="mb-2 text-sm text-warning-300" role="alert">
            {store.purchasesError}{' '}
            <button
              className="underline"
              disabled={store.discovering}
              onClick={() => void store.checkAll()}
            >
              Reintentar consulta de compras
            </button>
          </p>
        )}
        {(store.error || store.storageError) && (
          <p
            className="mb-4 rounded-xl border border-warning-500/30 p-3 text-sm text-warning-300"
            role="alert"
          >
            {store.storageError ?? store.error}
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
        {store.operations
          .filter((row) => !isArchived(row) && !dismissedNotices.has(noticeKey(row)))
          .map((row) => card(row))}
        {archived.length > 0 && (
          <section
            aria-label="Compras pendientes"
            className="mb-5 rounded-xl border border-warning-500/30 bg-surface-sunken"
          >
            <h2>
              <button
                className="flex w-full items-center justify-between gap-3 rounded-xl p-3 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary-300"
                aria-expanded={archivedExpanded}
                aria-controls="archived-point-purchases"
                onClick={() => setArchivedExpanded((v) => !v)}
              >
                <span className="flex items-center gap-2">
                  <Icon name="clock" size={18} className="text-warning-300" />
                  Compras pendientes <span className="text-fg-subtle">({archived.length})</span>
                </span>
                <Icon
                  name="chevron"
                  size={16}
                  className={archivedExpanded ? 'rotate-180' : undefined}
                />
              </button>
            </h2>
            <div
              id="archived-point-purchases"
              hidden={!archivedExpanded}
              className="max-h-[400px] overflow-y-auto px-3 [scrollbar-gutter:stable]"
            >
              {archived.map((row) => card(row, true))}
            </div>
          </section>
        )}
        {store.operations.length > 0 && (
          <p id="point-new-purchase-help" className="mb-4 text-xs text-fg-subtle">
            Comprar inicia una compra nueva e independiente. Para recuperar una operación anterior,
            usá Consultar estado, Continuar en Mercado Pago o Retomar pago en esa compra.
          </p>
        )}
        {returning &&
          !store.operations.length &&
          !store.loading &&
          !store.discovering &&
          !store.purchasesError && (
            <p className="mb-4 text-sm text-warning-300" role="status">
              No encontramos compras para esta cuenta. Si ya pagaste, no repitas el pago: actualizá
              el saldo o contactá soporte.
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
                    <p className="text-3xl font-extrabold tabular-nums">
                      {pointNumber(pack.points)}
                    </p>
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
                      store.operations.some(
                        (row) => row.creating && row.intent.packageId === pack.id,
                      ) || undefined
                    }
                    disabled={
                      store.creatingKey !== null ||
                      store.retryAt > now ||
                      Boolean(store.storageError)
                    }
                    onClick={(event) => {
                      if (event.detail <= 1) void store.buy(pack.id);
                    }}
                    aria-label={`Comprar ${pack.name}`}
                    aria-describedby={
                      store.operations.length ? 'point-new-purchase-help' : undefined
                    }
                  >
                    Comprar
                    {store.operations.some(
                      (row) => row.creating && row.intent.packageId === pack.id,
                    ) && <Spinner className="absolute right-2" />}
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
      </div>
    </section>
  );
}
