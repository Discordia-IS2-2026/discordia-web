import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPlatformStatus } from '@discordia/core';
import { PlatformStatusBanner } from './PlatformStatusBanner';

const realtime = vi.hoisted(() => ({ refresh: () => {} }));

vi.mock('@discordia/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@discordia/core')>(),
  getPlatformStatus: vi.fn(),
  usePlatformStatusUpdates: (refresh: () => void) => { realtime.refresh = refresh; },
}));

const incident = (id: string) => ({
  id, title: `Incidente ${id}`, description: 'Descripción del incidente',
  affectedServices: ['Voz'], status: 'degraded' as const,
  createdAt: '2026-01-01', resolvedAt: null, resolvedBy: null,
});

// El link "Ver estado" necesita el router.
const renderBanner = () => render(<MemoryRouter><PlatformStatusBanner /></MemoryRouter>);

afterEach(() => vi.useRealTimers());

describe('PlatformStatusBanner', () => {
  it('lleva al detalle en /status con "Ver estado"', async () => {
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [incident('1')] });
    renderBanner();
    expect(await screen.findByRole('link', { name: 'Ver estado' })).toHaveAttribute('href', '/status');
  });

  it('muestra un incidente por vez y permite navegar en ambas direcciones', async () => {
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [incident('1'), incident('2')] });
    renderBanner();
    expect(await screen.findByText('Incidente 1')).toBeInTheDocument();
    expect(screen.queryByText('Incidente 2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Incidente siguiente' }));
    expect(screen.getByText('Incidente 2')).toBeInTheDocument();
    expect(screen.getByText('2 de 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Incidente anterior' }));
    expect(screen.getByText('Incidente 1')).toBeInTheDocument();
  });

  it('mantiene los avisos cerrados al refrescar y muestra incidentes nuevos', async () => {
    vi.useFakeTimers();
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [incident('1')] });
    renderBanner();
    await act(async () => {});
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar avisos de incidentes' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(screen.queryByLabelText('Estado de la plataforma')).not.toBeInTheDocument();
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [incident('2'), incident('1')] });
    await act(async () => { realtime.refresh(); });
    expect(screen.getByText('Incidente 2')).toBeInTheDocument();
  });

  it('no consulta periódicamente y retira el aviso al resolver por evento', async () => {
    vi.useFakeTimers();
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [incident('1')] });
    const calls = vi.mocked(getPlatformStatus).mock.calls.length;
    renderBanner();
    await act(async () => {});
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(getPlatformStatus).toHaveBeenCalledTimes(calls + 1);
    vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'operational', incidents: [] });
    await act(async () => { realtime.refresh(); });
    expect(screen.queryByLabelText('Estado de la plataforma')).not.toBeInTheDocument();
  });
});
