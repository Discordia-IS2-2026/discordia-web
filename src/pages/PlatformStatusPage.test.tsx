import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getPlatformStatus } from '@discordia/core';
import { PlatformStatusPage } from './PlatformStatusPage';

const realtime = vi.hoisted(() => ({ refresh: () => {} }));

vi.mock('@discordia/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@discordia/core')>(),
  getPlatformStatus: vi.fn(),
  usePlatformStatusUpdates: (refresh: () => void) => { realtime.refresh = refresh; },
}));
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

it.each([
  ['operational', 'Operativo'], ['degraded', 'Degradado'], ['maintenance', 'En mantenimiento'],
] as const)('muestra el estado %s', async (status, label) => {
  vi.mocked(getPlatformStatus).mockResolvedValue({ status, incidents: [] });
  render(<PlatformStatusPage />);
  expect(await screen.findByText(label)).toBeInTheDocument();
});

it('muestra los incidentes activos y actualiza al resolverlos', async () => {
  vi.useFakeTimers();
  vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'degraded', incidents: [{
    id: '1', title: 'Problemas de voz', description: 'Conexiones intermitentes',
    affectedServices: ['Voz'], status: 'degraded', createdAt: '2026-11-11T12:00:00Z',
    resolvedAt: null, resolvedBy: null,
  }] });
  render(<PlatformStatusPage />);
  await act(async () => {});
  expect(screen.getByText('Problemas de voz')).toBeInTheDocument();
  expect(screen.getByText('Conexiones intermitentes')).toBeInTheDocument();
  expect(screen.getByText('Servicios afectados: Voz')).toBeInTheDocument();
  vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'operational', incidents: [] });
  await act(async () => { realtime.refresh(); });
  expect(screen.getByText('Operativo')).toBeInTheDocument();
  expect(screen.queryByText('Problemas de voz')).not.toBeInTheDocument();
  expect(screen.getByText(/No hay incidentes activos/)).toBeInTheDocument();
});

it('muestra el error sin anunciar operativo y permite reintentar', async () => {
  vi.mocked(getPlatformStatus).mockRejectedValueOnce(new Error('Sin conexión'));
  render(<PlatformStatusPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo consultar');
  expect(screen.queryByText('Operativo')).not.toBeInTheDocument();
  vi.mocked(getPlatformStatus).mockResolvedValue({ status: 'operational', incidents: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  expect(await screen.findByText('Operativo')).toBeInTheDocument();
});
