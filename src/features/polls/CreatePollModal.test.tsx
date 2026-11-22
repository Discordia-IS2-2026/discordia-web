import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CreatePollModal } from './CreatePollModal';

describe('CreatePollModal', () => {
  it('publica la pregunta, las respuestas escritas, la duración y la selección múltiple', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<CreatePollModal onClose={onClose} onCreate={onCreate} />);

    const publish = screen.getByRole('button', { name: 'Publicar' });
    expect(publish).toBeDisabled();

    await userEvent.type(screen.getByPlaceholderText('¿Qué querés preguntar?'), '¿Qué comemos?');
    await userEvent.type(screen.getByLabelText('Respuesta 1'), 'Pizza');
    // Enter en la última respuesta agrega otra.
    await userEvent.type(screen.getByLabelText('Respuesta 2'), 'Empanadas{Enter}');
    await waitFor(() => expect(screen.getByLabelText('Respuesta 3')).toHaveFocus());
    await userEvent.selectOptions(screen.getByLabelText('Duración'), '3 días');
    await userEvent.click(screen.getByLabelText('Permitir varias respuestas'));
    await userEvent.click(publish);

    expect(onCreate).toHaveBeenCalledWith({
      question: '¿Qué comemos?',
      answers: [
        { text: 'Pizza', emoji: null },
        { text: 'Empanadas', emoji: null },
      ],
      allowMultiselect: true,
      durationHours: 72,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('se pueden quitar respuestas mientras queden al menos 2', async () => {
    render(<CreatePollModal onClose={vi.fn()} onCreate={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /Quitar la respuesta/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar otra respuesta' }));
    await userEvent.click(screen.getByRole('button', { name: 'Quitar la respuesta 3' }));

    expect(screen.queryByLabelText('Respuesta 3')).not.toBeInTheDocument();
  });

  it('muestra el error del servidor y deja reintentar', async () => {
    const onCreate = vi
      .fn()
      .mockRejectedValue(new Error('Tu mensaje tiene palabras prohibidas: "pizza".'));
    const onClose = vi.fn();
    render(<CreatePollModal onClose={onClose} onCreate={onCreate} />);

    await userEvent.type(screen.getByPlaceholderText('¿Qué querés preguntar?'), '¿Qué comemos?');
    await userEvent.type(screen.getByLabelText('Respuesta 1'), 'Pizza');
    await userEvent.type(screen.getByLabelText('Respuesta 2'), 'Empanadas');
    await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('palabras prohibidas');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Publicar' })).toBeEnabled();
  });
});
