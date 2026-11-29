import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  BOOST_LEVEL_NAMES,
  boostBenefitLines,
  boostCountLabel,
  boostErrorMessage,
  boostProgress,
  boostSuccessMessage,
  boostsApi,
  canAffordBoost,
  getUserErrorMessage,
  insufficientPointsFrom,
  insufficientPointsMessage,
  maxAffordableBoosts,
  nextLevelLabel,
  pointsLabel,
  unlockedBenefitLines,
  withdrawSuccessMessage,
} from '@discordia/core';
import type { BoostMutation, BoostQuote, ServerBoosts } from '@discordia/core';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { cx } from '../../ui/cx';

export interface ServerBoostApi {
  get: (serverId: string, signal?: AbortSignal) => Promise<ServerBoosts>;
  quote: (signal?: AbortSignal) => Promise<BoostQuote>;
  boost: (serverId: string) => Promise<BoostMutation>;
  withdraw: (serverId: string, boostId: string) => Promise<BoostMutation>;
}

interface ServerBoostModalProps {
  serverId: string;
  serverName: string;
  onClose: () => void;
  /** El nivel cambió: el padre puede refrescar lo que depende de los beneficios. */
  onLevelChanged?: (boosts: ServerBoosts) => void;
  api?: ServerBoostApi;
}

type Pending = { kind: 'boost'; count: number } | { kind: 'withdraw'; boostId: string } | null;

/** Boostear el servidor con puntos, ver su nivel y retirar boosts propios. */
export function ServerBoostModal({
  serverId,
  serverName,
  onClose,
  onLevelChanged,
  api = boostsApi,
}: ServerBoostModalProps) {
  const [boosts, setBoosts] = useState<ServerBoosts | null>(null);
  const [quote, setQuote] = useState<BoostQuote | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(1);
  /** Progreso de una tanda de boosts: cuántos van de cuántos. */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoadError(null);
      try {
        const [summary, price] = await Promise.all([
          api.get(serverId, signal),
          // Sin billing igual se muestra el nivel; solo se deshabilita boostear.
          api.quote(signal).catch(() => null),
        ]);
        if (signal?.aborted) return;
        setBoosts(summary);
        setQuote(price);
      } catch (caughtError) {
        if (signal?.aborted) return;
        setLoadError(
          getUserErrorMessage(caughtError, 'No pudimos cargar los boosts del servidor.'),
        );
      }
    },
    [api, serverId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const run = async (action: NonNullable<Pending>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    let done = 0;
    let last: BoostMutation | null = null;
    const startLevel = boosts?.level;
    try {
      if (action.kind === 'boost') {
        // Uno por uno: cada boost es un cobro idempotente en billing. Si uno
        // falla, los anteriores ya quedaron cobrados y activos.
        setProgress({ done: 0, total: action.count });
        for (; done < action.count;) {
          last = await api.boost(serverId);
          done += 1;
          setBoosts(last);
          setProgress({ done, total: action.count });
        }
      } else {
        last = await api.withdraw(serverId, action.boostId);
        setBoosts(last);
      }
      const result = last as BoostMutation;
      const levelChanged =
        action.kind === 'boost' ? result.level !== startLevel : result.levelChanged;
      const summary = { ...result, levelChanged };
      setNotice(
        action.kind === 'boost'
          ? boostSuccessMessage(summary, done)
          : withdrawSuccessMessage(summary),
      );
      if (levelChanged) onLevelChanged?.(summary);
      setCount(1);
      setQuote(await api.quote().catch(() => quote));
    } catch (caughtError) {
      if (last && done > 0) {
        if (last.level !== startLevel) onLevelChanged?.(last);
        setNotice(`Se aplicaron ${done} de ${action.kind === 'boost' ? action.count : 1} boosts.`);
        setQuote(await api.quote().catch(() => quote));
      }
      const missing = insufficientPointsFrom(caughtError);
      if (missing !== null && quote) setQuote({ ...quote, missingPoints: String(missing) });
      setError(
        boostErrorMessage(
          caughtError,
          action.kind === 'boost'
            ? 'No pudimos boostear el servidor.'
            : 'No pudimos retirar el boost.',
        ),
      );
    } finally {
      setBusy(false);
      setProgress(null);
      setConfirming(null);
    }
  };

  const affordable = canAffordBoost(quote);
  const maxCount = Math.max(1, maxAffordableBoosts(quote));
  const batch = Math.min(count, maxCount);
  const batchPrice = quote ? Number(quote.pricePoints) * batch : null;

  return (
    <Modal busy={busy} labelledBy="server-boost-title" onClose={onClose} variant="sheet">
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-white/5 p-6 pb-4">
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-500/15 text-primary-300"
          >
            <Icon name="sparkles" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold" id="server-boost-title">
              Boosts de {serverName}
            </h2>
            <p className="text-sm text-fg-subtle">
              Gastá puntos para que el servidor suba de nivel y todos los miembros disfruten sus
              beneficios.
            </p>
          </div>
          <button
            aria-label="Cerrar"
            className="rounded-lg p-1 text-fg-subtle hover:bg-white/10 hover:text-fg"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            <Icon name="x" />
          </button>
        </header>

        <div className="grid gap-5 overflow-y-auto overscroll-contain p-6 pt-4">
          {loadError ? (
            <div
              className="grid gap-2 rounded-xl border border-danger-400/20 bg-danger-500/5 p-3 text-sm"
              role="alert"
            >
              <span>{loadError}</span>
              <Button
                className="justify-self-start"
                onClick={() => void load()}
                size="sm"
                variant="secondary"
              >
                Reintentar
              </Button>
            </div>
          ) : !boosts ? (
            <p className="flex items-center gap-2 text-sm text-fg-subtle" role="status">
              <Spinner /> Cargando boosts...
            </p>
          ) : (
            <>
              <section
                aria-label="Nivel del servidor"
                className="grid gap-2 rounded-2xl bg-white/5 p-4"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="text-base">{BOOST_LEVEL_NAMES[boosts.level]}</strong>
                  <span className="text-sm text-fg-subtle" data-testid="boost-count">
                    {boostCountLabel(boosts.boostCount)}
                  </span>
                </div>
                <div
                  aria-label="Progreso hacia el próximo nivel"
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={Math.round(boostProgress(boosts) * 100)}
                  className="h-2 overflow-hidden rounded-full bg-white/10"
                  role="progressbar"
                >
                  <div
                    className="h-full rounded-full bg-primary-400 transition-[width]"
                    style={{ width: `${boostProgress(boosts) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-fg-subtle">{nextLevelLabel(boosts)}</span>
              </section>

              <section aria-label="Beneficios desbloqueados" className="grid gap-1 text-sm">
                <h3 className="font-bold">Beneficios desbloqueados</h3>
                {unlockedBenefitLines(boosts).length > 0 ? (
                  <ul className="list-disc pl-5 text-fg-subtle">
                    {unlockedBenefitLines(boosts).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-fg-subtle">
                    Todavía ninguno: el servidor desbloquea el nivel 1 con{' '}
                    {boostCountLabel(boosts.levels[0]?.requiredBoosts ?? 5)}.
                  </p>
                )}
              </section>

              <ul aria-label="Niveles y beneficios" className="grid gap-2">
                {boosts.levels.map((level) => {
                  const unlocked = boosts.level >= level.level;
                  return (
                    <li
                      className={cx(
                        'rounded-xl border p-3 text-sm',
                        unlocked ? 'border-primary-400/40 bg-primary-500/10' : 'border-white/10',
                      )}
                      key={level.level}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>{BOOST_LEVEL_NAMES[level.level]}</span>
                        <span className="text-xs font-normal text-fg-subtle">
                          {unlocked ? 'Desbloqueado' : boostCountLabel(level.requiredBoosts)}
                        </span>
                      </div>
                      <ul className="mt-1 list-disc pl-5 text-fg-subtle">
                        {boostBenefitLines(level.level, level.benefits.emojiCapacity).map(
                          (line) => (
                            <li key={line}>{line}</li>
                          ),
                        )}
                      </ul>
                    </li>
                  );
                })}
              </ul>

              <section aria-label="Boostear" className="grid gap-2">
                {quote ? (
                  <p className="text-sm text-fg-subtle">
                    Cada boost cuesta{' '}
                    <strong className="text-fg">{pointsLabel(quote.pricePoints)}</strong>. Tu saldo:{' '}
                    <strong className="text-fg">{pointsLabel(quote.balance)}</strong>.
                  </p>
                ) : (
                  <p className="text-sm text-fg-subtle">No pudimos consultar tu saldo de puntos.</p>
                )}
                {quote && !affordable && (
                  <p className="rounded-xl bg-warning-500/10 p-3 text-sm" role="alert">
                    {insufficientPointsMessage(quote.missingPoints)}{' '}
                    <Link
                      className="font-bold text-primary-300 underline"
                      onClick={onClose}
                      to="/points"
                    >
                      Conseguir puntos
                    </Link>
                  </p>
                )}
                {confirming?.kind === 'boost' ? (
                  <div className="grid gap-2 rounded-xl border border-white/10 p-3 text-sm">
                    <span>
                      ¿Gastar {batchPrice !== null ? pointsLabel(batchPrice) : 'puntos'} para{' '}
                      {confirming.count > 1 ? `sumar ${confirming.count} boosts a` : 'boostear'}{' '}
                      {serverName}? Si después retirás un boost, los puntos no se devuelven.
                    </span>
                    <div className="flex justify-end gap-2">
                      <Button
                        disabled={busy}
                        onClick={() => setConfirming(null)}
                        size="sm"
                        variant="secondary"
                      >
                        Cancelar
                      </Button>
                      <Button disabled={busy} onClick={() => void run(confirming)} size="sm">
                        {busy
                          ? progress && progress.total > 1
                            ? `Boosteando ${progress.done}/${progress.total}...`
                            : 'Boosteando...'
                          : confirming.count > 1
                            ? `Confirmar ${confirming.count} boosts`
                            : 'Confirmar boost'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    {affordable && maxCount > 1 && (
                      <div
                        aria-label="Cantidad de boosts"
                        className="flex items-center gap-1 rounded-xl border border-white/10 p-1"
                        role="group"
                      >
                        <button
                          aria-label="Un boost menos"
                          className="grid size-8 place-items-center rounded-lg text-lg hover:bg-white/10 disabled:opacity-40"
                          disabled={busy || batch <= 1}
                          onClick={() => setCount(batch - 1)}
                          type="button"
                        >
                          −
                        </button>
                        <input
                          aria-label="Boosts a sumar"
                          className="w-12 bg-transparent text-center text-sm font-bold tabular-nums outline-none"
                          disabled={busy}
                          inputMode="numeric"
                          max={maxCount}
                          min={1}
                          onChange={(event) => {
                            const value = Number.parseInt(event.target.value, 10);
                            setCount(
                              Number.isFinite(value) ? Math.min(maxCount, Math.max(1, value)) : 1,
                            );
                          }}
                          type="number"
                          value={batch}
                        />
                        <button
                          aria-label="Un boost más"
                          className="grid size-8 place-items-center rounded-lg text-lg hover:bg-white/10 disabled:opacity-40"
                          disabled={busy || batch >= maxCount}
                          onClick={() => setCount(batch + 1)}
                          type="button"
                        >
                          +
                        </button>
                        <button
                          className="rounded-lg px-2 py-1 text-xs font-bold text-fg-subtle hover:bg-white/10 hover:text-fg disabled:opacity-40"
                          disabled={busy || batch >= maxCount}
                          onClick={() => setCount(maxCount)}
                          type="button"
                        >
                          Máx ({maxCount})
                        </button>
                      </div>
                    )}
                    <Button
                      disabled={busy || !affordable}
                      onClick={() => setConfirming({ kind: 'boost', count: batch })}
                    >
                      <Icon name="sparkles" />{' '}
                      {batch > 1 ? `Boostear ×${batch}` : 'Boostear servidor'}
                    </Button>
                    {batch > 1 && batchPrice !== null && (
                      <span className="text-sm text-fg-subtle">{pointsLabel(batchPrice)}</span>
                    )}
                  </div>
                )}
              </section>

              {boosts.myBoosts.length > 0 && (
                <section aria-label="Tus boosts" className="grid gap-2">
                  <h3 className="text-sm font-bold">
                    Tus boosts en este servidor ({boosts.myBoosts.length})
                  </h3>
                  <ul className="grid gap-1">
                    {boosts.myBoosts.map((boost) => (
                      <li
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm"
                        key={boost.id}
                      >
                        <span className="text-fg-subtle">
                          {new Date(boost.boostedAt).toLocaleDateString('es-AR')} ·{' '}
                          {pointsLabel(boost.pricePoints)}
                        </span>
                        {confirming?.kind === 'withdraw' && confirming.boostId === boost.id ? (
                          <span className="flex gap-1">
                            <Button
                              disabled={busy}
                              onClick={() => setConfirming(null)}
                              size="sm"
                              variant="secondary"
                            >
                              No
                            </Button>
                            <Button
                              disabled={busy}
                              onClick={() => void run(confirming)}
                              size="sm"
                              variant="danger"
                            >
                              Retirar sin reembolso
                            </Button>
                          </span>
                        ) : (
                          <Button
                            disabled={busy}
                            onClick={() => setConfirming({ kind: 'withdraw', boostId: boost.id })}
                            size="sm"
                            variant="danger-soft"
                          >
                            Retirar
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {notice && (
                <p className="text-sm text-success-400" role="status">
                  {notice}
                </p>
              )}
              {error && (
                <p className="text-sm text-danger-300" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
