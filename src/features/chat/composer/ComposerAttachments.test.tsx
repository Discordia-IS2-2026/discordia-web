import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PremiumContext } from '../../premium/PremiumContext';
import type { PremiumContextValue } from '../../premium/PremiumContext';
import { INACTIVE_SNAPSHOT } from '../../premium/premiumState';
import { ToastProvider } from '../../../state/ToastProvider';
import { MessageInput } from './MessageInput';

const MB = 1024 * 1024;
const fakeFile = (name: string, size: number) => {
  const file = new File(['x'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

function setup(isPremium: boolean) {
  const openPremium = vi.fn();
  const premium: PremiumContextValue = {
    ...INACTIVE_SNAPSHOT,
    phase: isPremium ? 'active' : 'inactive',
    status: 'ready',
    isPremium,
    plans: [],
    refresh: vi.fn(),
    pollUntilSettled: vi.fn(),
    startCheckout: vi.fn(),
    cancelRenewal: vi.fn(),
    openPremium,
  };
  render(
    <ToastProvider>
      <PremiumContext.Provider value={premium}>
        <MessageInput channelName="general" onSend={vi.fn()} />
      </PremiumContext.Provider>
    </ToastProvider>,
  );
  const pick = (file: File) =>
    fireEvent.change(screen.getByTestId('composer-file-input'), { target: { files: [file] } });
  return { openPremium, pick };
}

describe('adjuntos en el composer', () => {
  it('sin Premium, un archivo de más de 10 MB avisa y ofrece Premium', async () => {
    const { openPremium, pick } = setup(false);
    pick(fakeFile('video.pdf', 20 * MB));

    expect(await screen.findByRole('alert')).toHaveTextContent('supera los 10 MB');
    await userEvent.click(screen.getByRole('button', { name: 'Hacete Premium' }));
    expect(openPremium).toHaveBeenCalledOnce();
  });

  it('con Premium el mismo archivo no se rechaza por tamaño', async () => {
    const { pick } = setup(true);
    pick(fakeFile('video.pdf', 20 * MB));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Adjuntar archivos todavía no está disponible',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('más de 50 MB se rechaza sin ofrecer Premium', async () => {
    const { pick } = setup(true);
    pick(fakeFile('huge.pdf', 60 * MB));
    expect(await screen.findByRole('alert')).toHaveTextContent('supera el máximo de 50 MB');
    expect(screen.queryByRole('button', { name: 'Hacete Premium' })).not.toBeInTheDocument();
  });

  it('el botón Regalo abre el modal premium', async () => {
    const { openPremium } = setup(false);
    await userEvent.click(screen.getByRole('button', { name: 'Regalo' }));
    expect(openPremium).toHaveBeenCalledOnce();
  });
});
