import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EmojiPicker } from './EmojiPicker';

describe('EmojiPicker', () => {
  it('busca emojis por nombre en español y permite elegirlos', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<EmojiPicker onClose={vi.fn()} onSelect={onSelect} recentEmojis={[]} />);

    await user.type(screen.getByLabelText('Buscar emoji'), 'pizza');
    const options = await screen.findAllByRole('option', { name: /pizza/i });
    expect(options.length).toBeGreaterThan(0);

    await user.click(options[0]);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('cambia de categoría con las pestañas', async () => {
    const user = userEvent.setup();
    render(<EmojiPicker onClose={vi.fn()} onSelect={vi.fn()} recentEmojis={[]} />);

    await user.click(screen.getByRole('tab', { name: 'Banderas' }));
    expect(screen.getByText('Banderas')).toBeInTheDocument();
    expect(await screen.findAllByRole('option')).not.toHaveLength(0);
  });

  it('muestra los emojis recientes primero cuando hay historial', () => {
    render(<EmojiPicker onClose={vi.fn()} onSelect={vi.fn()} recentEmojis={['🔥', '✅']} />);

    expect(screen.getByRole('tab', { name: 'Usados recientemente' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Usados recientemente')).toBeInTheDocument();
  });

  it('avisa cuando no hay resultados', async () => {
    const user = userEvent.setup();
    render(<EmojiPicker onClose={vi.fn()} onSelect={vi.fn()} recentEmojis={[]} />);

    await user.type(screen.getByLabelText('Buscar emoji'), 'zzzzzzzz');
    expect(await screen.findByText('No se encontraron emojis.')).toBeInTheDocument();
  });
});
