import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import { memberTimedOutMessage } from '../servers/memberTimeout';
import {
  POLL_ANSWER_MAX,
  POLL_MAX_ANSWERS,
  POLL_MIN_ANSWERS,
  POLL_QUESTION_MAX,
} from '../types/message';
import type { CreatePollInput, Poll, PollDurationHours } from '../types/message';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** La encuesta terminó: la terminó el autor o venció (aunque el server no lo haya dicho todavía). */
export const isPollEnded = (poll: Poll, now: number = Date.now()): boolean =>
  poll.endedAt !== null || Date.parse(poll.expiresAt) <= now;

/** Personas que votaron (en una de varias respuestas, cada una cuenta una vez). */
export const pollVoterCount = (poll: Poll): number =>
  new Set(poll.answers.flatMap((answer) => answer.voterIds)).size;

/** Votos de todas las respuestas: base de los porcentajes, que así suman 100. */
const pollVoteCount = (poll: Poll): number =>
  poll.answers.reduce((total, answer) => total + answer.voterIds.length, 0);

/** Porcentaje entero de cada respuesta, por answerId. */
export const pollPercentages = (poll: Poll): Record<number, number> => {
  const total = pollVoteCount(poll);
  return Object.fromEntries(
    poll.answers.map((answer) => [
      answer.answerId,
      total === 0 ? 0 : Math.round((answer.voterIds.length / total) * 100),
    ]),
  );
};

/** Respuestas que votó el usuario. */
export const myPollVotes = (poll: Poll, userId: string | null | undefined): number[] =>
  userId
    ? poll.answers
        .filter((answer) => answer.voterIds.some((id) => id.toLowerCase() === userId.toLowerCase()))
        .map((answer) => answer.answerId)
    : [];

/** Las respuestas más votadas (empate = varias). Sin votos no hay ganadora. */
export const pollWinners = (poll: Poll): number[] => {
  const top = Math.max(0, ...poll.answers.map((answer) => answer.voterIds.length));
  return top === 0
    ? []
    : poll.answers
        .filter((answer) => answer.voterIds.length === top)
        .map((answer) => answer.answerId);
};

/** "5 votos", "1 voto". */
export const pollVotesLabel = (count: number): string =>
  `${count} ${count === 1 ? 'voto' : 'votos'}`;

/** Lo que falta para que termine: "Quedan 3 h", "Queda 1 min". Vacío si ya terminó. */
export const pollTimeLeftLabel = (poll: Poll, now: number = Date.now()): string => {
  if (isPollEnded(poll, now)) return '';
  const left = Date.parse(poll.expiresAt) - now;
  const [amount, unit] =
    left >= DAY
      ? [Math.floor(left / DAY), 'd']
      : left >= HOUR
        ? [Math.floor(left / HOUR), 'h']
        : [Math.max(1, Math.ceil(left / MINUTE)), 'min'];
  return `${amount === 1 ? 'Queda' : 'Quedan'} ${amount} ${unit}`;
};

const DURATION_LABELS: Record<PollDurationHours, string> = {
  1: '1 hora',
  4: '4 horas',
  8: '8 horas',
  24: '24 horas',
  72: '3 días',
  168: '1 semana',
  336: '2 semanas',
};

export const pollDurationLabel = (hours: PollDurationHours): string => DURATION_LABELS[hours];

/** Duración por defecto del formulario, como en Discord. */
export const DEFAULT_POLL_DURATION: PollDurationHours = 24;

/**
 * Valida el formulario antes de enviarlo (mismas reglas que messaging).
 * Las respuestas vacías se ignoran: el formulario siempre deja una de más.
 * Devuelve el input listo o el motivo por el que no se puede crear.
 */
export const buildPollInput = (draft: {
  question: string;
  answers: { text: string; emoji?: string | null }[];
  allowMultiselect: boolean;
  durationHours: PollDurationHours;
}): { input: CreatePollInput; error: null } | { input: null; error: string } => {
  const question = draft.question.trim();
  if (!question) return { input: null, error: 'Escribí una pregunta.' };
  if (question.length > POLL_QUESTION_MAX) {
    return { input: null, error: `La pregunta puede tener hasta ${POLL_QUESTION_MAX} caracteres.` };
  }
  const answers = draft.answers
    .map((answer) => ({ text: answer.text.trim(), emoji: answer.emoji || null }))
    .filter((answer) => answer.text.length > 0);
  if (answers.length < POLL_MIN_ANSWERS) {
    return { input: null, error: `Agregá al menos ${POLL_MIN_ANSWERS} respuestas.` };
  }
  if (answers.length > POLL_MAX_ANSWERS) {
    return { input: null, error: `Puede haber hasta ${POLL_MAX_ANSWERS} respuestas.` };
  }
  if (answers.some((answer) => answer.text.length > POLL_ANSWER_MAX)) {
    return {
      input: null,
      error: `Cada respuesta puede tener hasta ${POLL_ANSWER_MAX} caracteres.`,
    };
  }
  return {
    input: {
      question,
      answers,
      allowMultiselect: draft.allowMultiselect,
      durationHours: draft.durationHours,
    },
    error: null,
  };
};

const errorCode = (error: ApiError): string | null => {
  const nested = error.body?.error;
  return typeof nested === 'object' &&
    nested !== null &&
    typeof (nested as { code?: unknown }).code === 'string'
    ? (nested as { code: string }).code
    : null;
};

/** Mensaje en castellano para un error al crear, votar o terminar una encuesta. */
export const pollErrorMessage = (error: unknown, fallback: string): string => {
  const timedOut = memberTimedOutMessage(error);
  if (timedOut) return timedOut;
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : fallback;
  switch (errorCode(error)) {
    case 'poll_ended':
      return 'La encuesta ya terminó.';
    case 'not_found':
      return 'La encuesta ya no está disponible.';
    case 'invalid_answers':
      return 'Elegí respuestas válidas de la encuesta.';
    case 'invalid_poll':
      return 'Revisá la pregunta y las respuestas.';
  }
  return getUserErrorMessage(error, fallback);
};
