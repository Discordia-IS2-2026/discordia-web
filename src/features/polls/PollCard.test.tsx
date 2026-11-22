import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Poll } from '@discordia/core';

import { PollCard } from './PollCard';

const ME = 'me-1';

const basePoll = (overrides: Partial<Poll> = {}): Poll => ({
  question: '¿Qué comemos?',
  answers: [
    { answerId: 1, text: 'Pizza', emoji: '🍕', voterIds: ['otro'] },
    { answerId: 2, text: 'Empanadas', emoji: null, voterIds: [] },
  ],
  allowMultiselect: false,
  expiresAt: '2026-11-23T12:00:00.000Z',
  endedAt: null,
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-11-22T12:00:00.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PollCard', () => {
  it('elige una respuesta y vota con "Votar"', async () => {
    const onVote = vi.fn().mockResolvedValue(undefined);
    render(<PollCard currentUserId={ME} isAuthor={false} onVote={onVote} poll={basePoll()} />);

    expect(screen.getByText('Elegí una respuesta')).toBeInTheDocument();
    expect(screen.getByText('Queda 1 d')).toBeInTheDocument();
    const vote = screen.getByRole('button', { name: 'Votar' });
    expect(vote).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: /Pizza/ }));
    await userEvent.click(screen.getByRole('button', { name: /Empanadas/ }));
    // Una sola respuesta: la segunda reemplaza a la primera.
    expect(screen.getByRole('button', { name: /Pizza/ })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(vote);

    expect(onVote).toHaveBeenCalledWith([2]);
  });

  it('con selección múltiple suma respuestas', async () => {
    const onVote = vi.fn().mockResolvedValue(undefined);
    render(
      <PollCard
        currentUserId={ME}
        isAuthor={false}
        onVote={onVote}
        poll={basePoll({ allowMultiselect: true })}
      />,
    );

    expect(screen.getByText('Elegí una o más respuestas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Pizza/ }));
    await userEvent.click(screen.getByRole('button', { name: /Empanadas/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Votar' }));

    expect(onVote).toHaveBeenCalledWith([1, 2]);
  });

  it('después de votar muestra resultados, su voto y "Quitar voto"', async () => {
    const onVote = vi.fn().mockResolvedValue(undefined);
    const poll = basePoll();
    poll.answers[1]!.voterIds = [ME];
    render(<PollCard currentUserId={ME} isAuthor={false} onVote={onVote} poll={poll} />);

    expect(screen.getByText('Ya votaste')).toBeInTheDocument();
    expect(screen.getByText('Tu voto')).toBeInTheDocument();
    expect(screen.getAllByText('1 · 50%')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '2 votos' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Quitar voto' }));
    expect(onVote).toHaveBeenCalledWith([]);
  });

  it('"Ver resultados" sin votar y "Volver a votar"', async () => {
    render(<PollCard currentUserId={ME} isAuthor={false} onVote={vi.fn()} poll={basePoll()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ver resultados' }));
    expect(screen.getByText('1 · 100%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Volver a votar' }));
    expect(screen.getByRole('button', { name: 'Votar' })).toBeInTheDocument();
  });

  it('terminada: resultados finales con la ganadora y sin votar', () => {
    render(
      <PollCard
        currentUserId={ME}
        isAuthor
        onEnd={vi.fn()}
        onVote={vi.fn()}
        poll={basePoll({ endedAt: '2026-11-22T11:00:00.000Z' })}
      />,
    );

    expect(screen.getByText('Resultados finales')).toBeInTheDocument();
    expect(screen.getByText('Encuesta finalizada')).toBeInTheDocument();
    const winner = screen.getByText('Pizza').closest('li')!;
    expect(within(winner).getByText('Ganadora')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Votar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalizar encuesta' })).not.toBeInTheDocument();
  });

  it('al vencer se cierra sola', async () => {
    render(
      <PollCard
        currentUserId={ME}
        isAuthor={false}
        onVote={vi.fn()}
        poll={basePoll({ expiresAt: '2026-11-22T12:00:20.000Z' })}
      />,
    );
    expect(screen.getByText('Queda 1 min')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(screen.getByText('Encuesta finalizada')).toBeInTheDocument();
  });

  it('el autor la finaliza después de confirmar', async () => {
    const onEnd = vi.fn().mockResolvedValue(undefined);
    render(
      <PollCard currentUserId={ME} isAuthor onEnd={onEnd} onVote={vi.fn()} poll={basePoll()} />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Finalizar encuesta' }));
    await userEvent.click(screen.getByRole('button', { name: 'Finalizar' }));

    expect(onEnd).toHaveBeenCalled();
  });

  it('aislado: ve resultados y el motivo, sin votar', () => {
    render(
      <PollCard
        currentUserId={ME}
        disabledReason="Estás aislado hasta las 13:00"
        isAuthor={false}
        onVote={vi.fn()}
        poll={basePoll()}
      />,
    );

    expect(screen.getByText('Estás aislado hasta las 13:00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Votar' })).not.toBeInTheDocument();
  });

  it('muestra el error del voto', async () => {
    const onVote = vi.fn().mockRejectedValue(new Error('No se pudo votar.'));
    render(<PollCard currentUserId={ME} isAuthor={false} onVote={onVote} poll={basePoll()} />);

    await userEvent.click(screen.getByRole('button', { name: /Pizza/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Votar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo votar.');
  });
});
