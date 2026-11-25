import { describe, expect, it } from 'vitest';

import type { Poll } from '../types/message';
import {
  buildPollInput,
  isPollEnded,
  myPollVotes,
  pollPercentages,
  pollTimeLeftLabel,
  pollVoterCount,
  pollVotesLabel,
  pollWinners,
} from './pollState';

const NOW = Date.parse('2026-11-22T12:00:00.000Z');

const poll = (overrides: Partial<Poll> = {}): Poll => ({
  question: '¿Qué comemos?',
  answers: [
    { answerId: 1, text: 'Pizza', emoji: '🍕', voterIds: ['ana', 'beto'] },
    { answerId: 2, text: 'Empanadas', emoji: null, voterIds: ['beto'] },
    { answerId: 3, text: 'Milanesa', emoji: null, voterIds: [] },
  ],
  allowMultiselect: true,
  expiresAt: '2026-11-23T12:00:00.000Z',
  endedAt: null,
  ...overrides,
});

describe('isPollEnded', () => {
  it('abierta hasta expiresAt, terminada si venció o tiene endedAt', () => {
    expect(isPollEnded(poll(), NOW)).toBe(false);
    expect(isPollEnded(poll({ expiresAt: '2026-11-22T11:59:00.000Z' }), NOW)).toBe(true);
    expect(isPollEnded(poll({ endedAt: '2026-11-22T11:00:00.000Z' }), NOW)).toBe(true);
  });
});

describe('conteos', () => {
  it('cuenta personas una vez y porcentajes sobre el total de votos', () => {
    expect(pollVoterCount(poll())).toBe(2);
    expect(pollPercentages(poll())).toEqual({ 1: 67, 2: 33, 3: 0 });
    expect(
      pollPercentages(poll({ answers: poll().answers.map((a) => ({ ...a, voterIds: [] })) })),
    ).toEqual({
      1: 0,
      2: 0,
      3: 0,
    });
  });

  it('votos propios sin importar mayúsculas', () => {
    expect(myPollVotes(poll(), 'BETO')).toEqual([1, 2]);
    expect(myPollVotes(poll(), null)).toEqual([]);
  });

  it('ganadoras: la más votada, todas en empate, ninguna sin votos', () => {
    expect(pollWinners(poll())).toEqual([1]);
    expect(
      pollWinners(
        poll({
          answers: poll().answers.map((a) => ({ ...a, voterIds: a.answerId < 3 ? ['x'] : [] })),
        }),
      ),
    ).toEqual([1, 2]);
    expect(
      pollWinners(poll({ answers: poll().answers.map((a) => ({ ...a, voterIds: [] })) })),
    ).toEqual([]);
  });

  it('singular y plural', () => {
    expect(pollVotesLabel(1)).toBe('1 voto');
    expect(pollVotesLabel(0)).toBe('0 votos');
  });
});

describe('pollTimeLeftLabel', () => {
  it.each([
    ['2026-11-25T12:00:00.000Z', 'Quedan 3 d'],
    ['2026-11-23T12:00:00.000Z', 'Queda 1 d'],
    ['2026-11-22T17:30:00.000Z', 'Quedan 5 h'],
    ['2026-11-22T12:04:10.000Z', 'Quedan 5 min'],
    ['2026-11-22T12:00:20.000Z', 'Queda 1 min'],
    ['2026-11-22T11:00:00.000Z', ''],
  ])('vence %s → %j', (expiresAt, label) => {
    expect(pollTimeLeftLabel(poll({ expiresAt }), NOW)).toBe(label);
  });
});

describe('buildPollInput', () => {
  const draft = {
    question: ' ¿Qué comemos? ',
    answers: [{ text: ' Pizza ', emoji: '🍕' }, { text: 'Empanadas' }, { text: '   ' }],
    allowMultiselect: false,
    durationHours: 24 as const,
  };

  it('recorta, descarta respuestas vacías y arma el input', () => {
    expect(buildPollInput(draft)).toEqual({
      input: {
        question: '¿Qué comemos?',
        answers: [
          { text: 'Pizza', emoji: '🍕' },
          { text: 'Empanadas', emoji: null },
        ],
        allowMultiselect: false,
        durationHours: 24,
      },
      error: null,
    });
  });

  it.each([
    [{ ...draft, question: '  ' }, 'Escribí una pregunta.'],
    [{ ...draft, question: 'x'.repeat(301) }, 'La pregunta puede tener hasta 300 caracteres.'],
    [{ ...draft, answers: [{ text: 'Sola' }, { text: '' }] }, 'Agregá al menos 2 respuestas.'],
    [
      { ...draft, answers: [{ text: 'x'.repeat(56) }, { text: 'b' }] },
      'Cada respuesta puede tener hasta 55 caracteres.',
    ],
  ])('rechaza un borrador inválido', (input, error) => {
    expect(buildPollInput(input)).toEqual({ input: null, error });
  });
});
