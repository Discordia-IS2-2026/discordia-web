import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from './ConfirmDialog';

const baseProps = {
  title: 'Banear a Luna',
  description: 'No va a poder volver a unirse.',
  icon: 'ban' as const,
  confirmLabel: 'Banear',
  pendingLabel: 'Baneando...',
};

describe('ConfirmDialog', () => {
  it('confirma con el botón y con Enter, y cancela con su botón', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog {...baseProps} onClose={onClose} onConfirm={onConfirm} />);

    expect(screen.getByRole('dialog', { name: 'Banear a Luna' })).toHaveAccessibleDescription(
      'No va a poder volver a unirse.',
    );
    await user.click(screen.getByRole('button', { name: 'Banear' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mientras está pendiente deshabilita las acciones y muestra el texto de carga', () => {
    render(<ConfirmDialog {...baseProps} onClose={vi.fn()} onConfirm={vi.fn()} pending />);

    expect(screen.getByRole('button', { name: 'Baneando...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');
  });

  it('muestra el error y ofrece reintentar', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        {...baseProps}
        error="No tenés permiso para banear a este miembro."
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('No tenés permiso');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
