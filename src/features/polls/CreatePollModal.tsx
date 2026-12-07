import { lazy, Suspense, useId, useRef, useState } from 'react';

import {
  buildPollInput,
  DEFAULT_POLL_DURATION,
  POLL_ANSWER_MAX,
  POLL_DURATIONS_HOURS,
  POLL_MAX_ANSWERS,
  POLL_MIN_ANSWERS,
  POLL_QUESTION_MAX,
  pollDurationLabel,
  pollErrorMessage,
} from '@discordia/core';
import type { CreatePollInput, PollDurationHours } from '@discordia/core';

import { useRecentReactions } from '../../components/messaging/recentEmojis';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';

const EmojiPicker = lazy(() =>
  import('../../components/messaging/EmojiPicker').then((module) => ({
    default: module.EmojiPicker,
  })),
);

interface DraftAnswer {
  key: number;
  text: string;
  emoji: string | null;
}

interface CreatePollModalProps {
  onClose: () => void;
  onCreate: (input: CreatePollInput) => Promise<void>;
}

let nextKey = 0;
const emptyAnswer = (): DraftAnswer => ({ key: nextKey++, text: '', emoji: null });

/** "Crear encuesta" como en Discord: pregunta, 2 a 10 respuestas, duración y selección múltiple. */
export function CreatePollModal({ onClose, onCreate }: CreatePollModalProps) {
  const titleId = useId();
  const questionId = useId();
  const durationId = useId();
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<DraftAnswer[]>(() =>
    Array.from({ length: POLL_MIN_ANSWERS }, emptyAnswer),
  );
  const [durationHours, setDurationHours] = useState<PollDurationHours>(DEFAULT_POLL_DURATION);
  const [allowMultiselect, setAllowMultiselect] = useState(false);
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recent = useRecentReactions();
  const answerRefs = useRef(new Map<number, HTMLInputElement>());

  const draft = { question, answers, allowMultiselect, durationHours };
  const built = buildPollInput(draft);
  const dirty = question.trim() !== '' || answers.some((answer) => answer.text.trim() !== '');

  const requestClose = () => {
    if (submitting) return;
    if (!dirty || window.confirm('¿Descartar la encuesta?')) onClose();
  };

  const updateAnswer = (key: number, patch: Partial<DraftAnswer>) =>
    setAnswers((current) =>
      current.map((answer) => (answer.key === key ? { ...answer, ...patch } : answer)),
    );

  const addAnswer = () => {
    const answer = emptyAnswer();
    setAnswers((current) => [...current, answer]);
    requestAnimationFrame(() => answerRefs.current.get(answer.key)?.focus());
  };

  const submit = async () => {
    if (!built.input) {
      setError(built.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate(built.input);
      onClose();
    } catch (createError) {
      setError(pollErrorMessage(createError, 'No se pudo crear la encuesta.'));
      setSubmitting(false);
    }
  };

  return (
    <Modal busy={submitting} labelledBy={titleId} onClose={requestClose} variant="sheet">
      <form
        className="flex max-h-[90dvh] flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <h2 className="flex items-center gap-2 text-lg font-extrabold" id={titleId}>
            <Icon name="poll" />
            Crear encuesta
          </h2>
          <IconButton icon="x" label="Cerrar" onClick={requestClose} />
        </div>

        <div className="grid gap-5 overflow-y-auto px-5 py-4">
          <div className="grid gap-1.5">
            <label
              className="text-xs font-bold tracking-wider text-fg-subtle uppercase"
              htmlFor={questionId}
            >
              Pregunta
            </label>
            <div className="field flex items-center bg-surface-sunken px-3 py-2">
              <input
                className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
                data-autofocus=""
                id={questionId}
                maxLength={POLL_QUESTION_MAX}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="¿Qué querés preguntar?"
                value={question}
              />
              <span className="ml-2 text-[11px] text-fg-faint tabular-nums">
                {question.length}/{POLL_QUESTION_MAX}
              </span>
            </div>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-xs font-bold tracking-wider text-fg-subtle uppercase">
              Respuestas
            </legend>
            {answers.map((answer, index) => (
              <div className="relative" key={answer.key}>
                <div className="field flex items-center gap-2 bg-surface-sunken px-2 py-1.5">
                  <button
                    aria-label={
                      answer.emoji
                        ? `Quitar emoji de la respuesta ${index + 1}`
                        : `Agregar emoji a la respuesta ${index + 1}`
                    }
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-lg text-fg-subtle transition hover:bg-white/5 hover:text-fg"
                    onClick={() =>
                      answer.emoji
                        ? updateAnswer(answer.key, { emoji: null })
                        : setPickerFor((current) => (current === answer.key ? null : answer.key))
                    }
                    type="button"
                  >
                    {answer.emoji ?? <Icon name="smile" size={18} />}
                  </button>
                  <input
                    aria-label={`Respuesta ${index + 1}`}
                    className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
                    maxLength={POLL_ANSWER_MAX}
                    onChange={(event) => updateAnswer(answer.key, { text: event.target.value })}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        index === answers.length - 1 &&
                        answers.length < POLL_MAX_ANSWERS
                      ) {
                        event.preventDefault();
                        addAnswer();
                      }
                    }}
                    placeholder="Escribí una respuesta"
                    ref={(node) => {
                      if (node) answerRefs.current.set(answer.key, node);
                      else answerRefs.current.delete(answer.key);
                    }}
                    value={answer.text}
                  />
                  {answers.length > POLL_MIN_ANSWERS && (
                    <IconButton
                      icon="x"
                      label={`Quitar la respuesta ${index + 1}`}
                      onClick={() =>
                        setAnswers((current) => current.filter((item) => item.key !== answer.key))
                      }
                    />
                  )}
                </div>
                {pickerFor === answer.key && (
                  <div className="absolute top-full left-0 z-10 mt-1">
                    <Suspense fallback={null}>
                      <EmojiPicker
                        onClose={() => setPickerFor(null)}
                        onSelect={(emoji) => {
                          updateAnswer(answer.key, { emoji });
                          setPickerFor(null);
                        }}
                        recentEmojis={recent}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            ))}
            {answers.length < POLL_MAX_ANSWERS && (
              <button
                className="flex items-center gap-2 justify-self-start rounded-lg px-2 py-1.5 text-sm font-semibold text-primary-300 transition hover:bg-primary-500/10"
                onClick={addAnswer}
                type="button"
              >
                <Icon name="plus" size={16} />
                Agregar otra respuesta
              </button>
            )}
          </fieldset>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="grid gap-1.5">
              <label
                className="text-xs font-bold tracking-wider text-fg-subtle uppercase"
                htmlFor={durationId}
              >
                Duración
              </label>
              <select
                className="field bg-surface-sunken px-3 py-2 text-sm text-fg"
                id={durationId}
                onChange={(event) =>
                  setDurationHours(Number(event.target.value) as PollDurationHours)
                }
                value={durationHours}
              >
                {POLL_DURATIONS_HOURS.map((hours) => (
                  <option key={hours} value={hours}>
                    {pollDurationLabel(hours)}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-secondary">
              <input
                checked={allowMultiselect}
                className="h-4 w-4 accent-[var(--color-primary-500)]"
                onChange={(event) => setAllowMultiselect(event.target.checked)}
                type="checkbox"
              />
              Permitir varias respuestas
            </label>
          </div>

          {error && (
            <p
              className="animate-enter rounded-xl bg-danger-500/10 px-3 py-2 text-sm text-danger-300"
              role="alert"
            >
              {error}
            </p>
          )}
        </div>

        <div className={cx('flex justify-end gap-2 border-t border-white/10 px-5 py-4')}>
          <Button disabled={submitting} onClick={requestClose} size="lg" variant="secondary">
            Cancelar
          </Button>
          <Button disabled={!built.input} loading={submitting} size="lg" type="submit">
            Publicar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
