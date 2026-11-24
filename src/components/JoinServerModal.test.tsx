import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { JoinServerModal } from './JoinServerModal';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('sin onBack no muestra la flecha (abierto desde el riel o el inicio)', () => {
  render(<JoinServerModal onClose={vi.fn()} onContinue={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Atrás' })).not.toBeInTheDocument();
});

it('la flecha vuelve a las plantillas de Crear servidor', async () => {
  const onBack = vi.fn();
  render(<JoinServerModal onClose={vi.fn()} onContinue={vi.fn()} onBack={onBack} />);
  await userEvent.click(screen.getByRole('button', { name: 'Atrás' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

it('si ya se escribió una invitación, pide confirmar antes de volver', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const onBack = vi.fn();
  const user = userEvent.setup();
  render(<JoinServerModal onClose={vi.fn()} onContinue={vi.fn()} onBack={onBack} />);
  await user.type(screen.getByLabelText('Código o URL de invitación'), 'abc');
  await user.click(screen.getByRole('button', { name: 'Atrás' }));
  expect(onBack).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Atrás' }));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(onBack).toHaveBeenCalledTimes(1);
});
