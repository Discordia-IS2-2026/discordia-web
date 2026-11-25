import { useEffect, useId, useState } from 'react';

import {
  isPollEnded,
  myPollVotes,
  pollErrorMessage,
  pollPercentages,
  pollTimeLeftLabel,
  pollVoterCount,
  pollVotesLabel,
  pollWinners,
} from '@discordia/core';
import type { Poll } from '@discordia/core';

import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { PollVotersModal } from './PollVotersModal';

const errorMessage = pollErrorMessage;

/** Re-renderiza cada 30 s para el "Quedan…" y para cerrar la encuesta al vencer. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

interface PollCardProps {
  poll: Poll;
  currentUserId: string | null;
  /** Es el autor: puede terminarla antes de tiempo. */
  isAuthor: boolean;
  /** Reemplaza el voto propio; [] lo quita. Sin esto (p. ej. aislado) no se vota. */
  onVote?: (answerIds: number[]) => Promise<void>;
  onEnd?: () => Promise<void>;
  /** Motivo por el que no se puede votar (aislamiento temporal). */
  disabledReason?: string | null;
}

/**
 * Encuesta como en Discord: se eligen respuestas y se confirma con "Votar";
 * después (o con "Ver resultados") se ven los porcentajes. Al terminar queda
 * marcada la ganadora.
 */
export function PollCard({
  poll,
  currentUserId,
  isAuthor,
  onVote,
  onEnd,
  disabledReason = null,
}: PollCardProps) {
  const titleId = useId();
  const now = useNow(!poll.endedAt);
  const ended = isPollEnded(poll, now);
  const myVotes = myPollVotes(poll, currentUserId);
  const hasVoted = myVotes.length > 0;
  const [selected, setSelected] = useState<number[]>([]);
  const [peeking, setPeeking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showVoters, setShowVoters] = useState(false);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const canVote = Boolean(onVote) && !ended && !disabledReason;
  const showResults = ended || hasVoted || peeking || !canVote;
  const percentages = pollPercentages(poll);
  const winners = ended ? pollWinners(poll) : [];
  const voters = pollVoterCount(poll);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setSelected([]);
      setPeeking(false);
    } catch (actionError) {
      setError(errorMessage(actionError, fallback));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (answerId: number) =>
    setSelected((current) =>
      poll.allowMultiselect
        ? current.includes(answerId)
          ? current.filter((id) => id !== answerId)
          : [...current, answerId]
        : current.includes(answerId)
          ? []
          : [answerId],
    );

  const status = ended ? 'Encuesta finalizada' : pollTimeLeftLabel(poll, now);

  return (
    <section
      aria-labelledby={titleId}
      className="mt-1.5 w-full max-w-[560px] rounded-2xl border border-white/10 bg-surface-raised p-4"
      data-poll=""
    >
      <h3 className="text-base leading-6 font-bold break-words text-fg" id={titleId}>
        {poll.question}
      </h3>
      <p className="mt-0.5 text-xs text-fg-subtle">
        {ended
          ? 'Resultados finales'
          : showResults
            ? hasVoted
              ? 'Ya votaste'
              : 'Resultados'
            : poll.allowMultiselect
              ? 'Elegí una o más respuestas'
              : 'Elegí una respuesta'}
      </p>

      <ul className="mt-3 grid gap-2">
        {poll.answers.map((answer) => {
          const mine = myVotes.includes(answer.answerId);
          const isSelected = selected.includes(answer.answerId);
          const winner = winners.includes(answer.answerId);
          const percentage = percentages[answer.answerId] ?? 0;
          const label = (
            <>
              {answer.emoji && (
                <span aria-hidden="true" className="text-lg leading-none">
                  {answer.emoji}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate font-semibold">{answer.text}</span>
            </>
          );

          if (!showResults) {
            return (
              <li key={answer.answerId}>
                <button
                  aria-pressed={isSelected}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition',
                    isSelected
                      ? 'border-primary-400 bg-primary-500/10 text-fg'
                      : 'border-white/10 bg-white/[0.03] text-fg-secondary hover:border-white/20 hover:bg-white/[0.06]',
                  )}
                  disabled={busy}
                  onClick={() => toggle(answer.answerId)}
                  type="button"
                >
                  {label}
                  <span
                    aria-hidden="true"
                    className={cx(
                      'grid h-5 w-5 shrink-0 place-items-center border-2 transition',
                      poll.allowMultiselect ? 'rounded-md' : 'rounded-full',
                      isSelected ? 'border-primary-400 bg-primary-500 text-fg' : 'border-fg-faint',
                    )}
                  >
                    {isSelected && <Icon name="check" size={12} />}
                  </span>
                </button>
              </li>
            );
          }

          return (
            <li
              className={cx(
                'relative overflow-hidden rounded-xl border px-3 py-2.5 text-sm',
                winner
                  ? 'border-success-400/60'
                  : mine
                    ? 'border-primary-400/70'
                    : 'border-white/10',
              )}
              data-answer-result=""
              key={answer.answerId}
            >
              <div
                aria-hidden="true"
                className={cx(
                  'absolute inset-y-0 left-0 transition-[width] duration-500',
                  winner ? 'bg-success-500/20' : mine ? 'bg-primary-500/20' : 'bg-white/[0.06]',
                )}
                style={{ width: `${percentage}%` }}
              />
              <div className="relative flex items-center gap-3">
                {label}
                {winner && (
                  <span className="rounded-full bg-success-500/15 px-2 py-0.5 text-[11px] font-bold text-success-300">
                    Ganadora
                  </span>
                )}
                {mine && (
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-primary-200">
                    <Icon name="check" size={12} />
                    Tu voto
                  </span>
                )}
                <span className="shrink-0 text-xs font-bold text-fg-subtle tabular-nums">
                  {answer.voterIds.length} · {percentage}%
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-fg-subtle">
        <button
          className="font-semibold hover:text-fg hover:underline disabled:no-underline"
          disabled={voters === 0}
          onClick={() => setShowVoters(true)}
          type="button"
        >
          {pollVotesLabel(voters)}
        </button>
        {status && <span aria-hidden="true">·</span>}
        {status && <span role="status">{status}</span>}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canVote && !hasVoted && !peeking && (
            <Button disabled={busy} onClick={() => setPeeking(true)} size="sm" variant="secondary">
              Ver resultados
            </Button>
          )}
          {canVote && peeking && !hasVoted && (
            <Button disabled={busy} onClick={() => setPeeking(false)} size="sm" variant="secondary">
              Volver a votar
            </Button>
          )}
          {canVote && hasVoted && (
            <Button
              disabled={busy}
              onClick={() => void run(() => onVote!([]), 'No se pudo quitar el voto.')}
              size="sm"
              variant="secondary"
            >
              Quitar voto
            </Button>
          )}
          {isAuthor && onEnd && !ended && (
            <Button
              disabled={busy}
              onClick={() => {
                setEndError(null);
                setConfirmingEnd(true);
              }}
              size="sm"
              variant="secondary"
            >
              Finalizar encuesta
            </Button>
          )}
          {canVote && !showResults && (
            <Button
              disabled={selected.length === 0}
              loading={busy}
              onClick={() => void run(() => onVote!(selected), 'No se pudo votar.')}
              size="sm"
            >
              Votar
            </Button>
          )}
        </div>
      </div>

      {disabledReason && !ended && <p className="mt-2 text-xs text-fg-faint">{disabledReason}</p>}
      {error && (
        <p className="mt-2 text-xs text-danger-300" role="alert">
          {error}
        </p>
      )}

      {showVoters && <PollVotersModal onClose={() => setShowVoters(false)} poll={poll} />}
      {confirmingEnd && onEnd && (
        <ConfirmDialog
          confirmLabel="Finalizar"
          description="Nadie más va a poder votar y se van a mostrar los resultados finales."
          error={endError}
          icon="poll"
          onClose={() => setConfirmingEnd(false)}
          onConfirm={() => {
            setBusy(true);
            setEndError(null);
            onEnd().then(
              () => {
                setBusy(false);
                setConfirmingEnd(false);
              },
              (endFailure: unknown) => {
                setBusy(false);
                setEndError(errorMessage(endFailure, 'No se pudo finalizar la encuesta.'));
              },
            );
          }}
          pending={busy}
          pendingLabel="Finalizando..."
          title="¿Finalizar la encuesta?"
          tone="warning"
        />
      )}
    </section>
  );
}
