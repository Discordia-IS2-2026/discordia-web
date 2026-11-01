import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useToast } from './ToastContext';
import { TOAST_DURATION_MS, ToastProvider } from './ToastProvider';
import type { ToastOptions } from './ToastContext';

function Trigger({ message, options }: { message: string; options?: ToastOptions }) {
  const toast = useToast();
  return (
    <button onClick={() => toast.show(message, options)} type="button">
      Avisar
    </button>
  );
}

afterEach(() => vi.useRealTimers());

describe('ToastProvider', () => {
  it('los avisos transitorios se cierran solos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <ToastProvider>
        <Trigger message="Nico fue desbaneado" />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Avisar' }));
    expect(screen.getByRole('status')).toHaveTextContent('Nico fue desbaneado');

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 10));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('los persistentes esperan a que se cierren y la misma clave reemplaza', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ToastProvider>
        <Trigger message="Primero" options={{ duration: null, key: 'k' }} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Avisar' }));
    rerender(
      <ToastProvider>
        <Trigger message="Segundo" options={{ duration: null, key: 'k' }} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Avisar' }));

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Segundo');

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
