import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Modal } from './Modal';

const pressEscape = () =>
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));

function Harness({ busy = false }: { busy?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} type="button">
        Abrir
      </button>
      {open && (
        <Modal busy={busy} label="Prueba" onClose={() => setOpen(false)}>
          <button type="button">Primero</button>
          <button type="button">Último</button>
        </Modal>
      )}
    </>
  );
}

describe('Modal', () => {
  it('enfoca el primer control, cierra con Esc y devuelve el foco', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Abrir' });
    await user.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Prueba' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Primero' })).toHaveFocus();

    pressEscape();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('atrapa el foco: Tab desde el último vuelve al primero y Shift+Tab al revés', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    const first = screen.getByRole('button', { name: 'Primero' });
    const last = screen.getByRole('button', { name: 'Último' });

    last.focus();
    await user.tab();
    expect(first).toHaveFocus();

    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('no se cierra con Esc mientras hay una acción en curso', async () => {
    const user = userEvent.setup();
    render(<Harness busy />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));

    pressEscape();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');
  });
});
