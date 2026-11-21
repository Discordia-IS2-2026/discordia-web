import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@discordia/core';
import type * as Core from '@discordia/core';
import { pointsApi } from '../services/api/points';
import type { PointPurchase } from '../services/api/points';
import { savePointIntent, readPointIntent } from '../features/points/pointStoreState';
import { PointsPage } from './PointsPage';

const identity = vi.hoisted(() => ({ id: 'alice' }));
vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  useAuth: () => ({ user: identity.id ? { id: identity.id } : null }),
}));
const id = '11111111-1111-4111-8111-111111111111',
  packageId = '22222222-2222-4222-8222-222222222222';
const pending: PointPurchase = {
  id,
  packageId,
  packageName: 'Oferta dinámica',
  points: '550',
  amountMinor: '500000',
  currency: 'ARS',
  status: 'PENDING_PAYMENT',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 1800000).toISOString(),
  creditedAt: null,
  reviewRequired: false,
  checkout: {
    status: 'READY',
    checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORD123',
  },
};
const paid: PointPurchase = {
  ...pending,
  status: 'PAYMENT_CONFIRMED',
  creditedAt: new Date().toISOString(),
  checkout: { status: 'READY', checkoutUrl: null },
};
const movement = {
  id,
  type: 'POINT_PURCHASE',
  delta: '550',
  balanceAfter: '550',
  version: '1',
  originType: 'point.purchase',
  originId: id,
  createdAt: new Date().toISOString(),
};
const mount = (props: Parameters<typeof PointsPage>[0] = {}) =>
  render(
    <MemoryRouter>
      <PointsPage {...props} />
    </MemoryRouter>,
  );
beforeEach(() => {
  identity.id = 'alice';
  localStorage.clear();
  vi.spyOn(pointsApi, 'packages').mockResolvedValue([
    {
      id: packageId,
      code: 'dynamic',
      name: 'Oferta dinámica',
      points: '550',
      amountMinor: '500000',
      currency: 'ARS',
    },
  ]);
  vi.spyOn(pointsApi, 'wallet').mockResolvedValue({ balance: '0', version: '0' });
  vi.spyOn(pointsApi, 'movements').mockResolvedValue({ data: [], nextCursor: null });
  vi.spyOn(pointsApi, 'purchase').mockResolvedValue(pending);
  vi.spyOn(pointsApi, 'start').mockResolvedValue(pending);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('renders an empty server catalog without inventing offers or a purchase', async () => {
  vi.mocked(pointsApi.packages).mockResolvedValue([]);
  mount();
  await screen.findByText('No hay paquetes disponibles por el momento.');
  expect(screen.queryByRole('button', { name: /Comprar / })).not.toBeInTheDocument();
  expect(pointsApi.start).not.toHaveBeenCalled();
});
it('logout removes the store without sending requests for another actor', () => {
  identity.id = '';
  mount();
  expect(screen.queryByRole('heading', { name: 'Tienda de puntos' })).not.toBeInTheDocument();
  expect(pointsApi.packages).not.toHaveBeenCalled();
  expect(pointsApi.wallet).not.toHaveBeenCalled();
});
it('loads real API values and persists an intent before POST, preventing duplicate clicks', async () => {
  let resolve!: (p: PointPurchase) => void;
  vi.mocked(pointsApi.start).mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const navigate = vi.fn();
  mount({ navigateTo: navigate });
  const button = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByText('ARS 5.000,00')).toBeInTheDocument();
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(1));
  const attempt = readPointIntent('alice')!;
  expect(attempt.packageId).toBe(packageId);
  expect(pointsApi.start).toHaveBeenCalledWith(packageId, attempt.key, expect.any(AbortSignal));
  await act(async () => resolve(pending));
  expect(navigate).toHaveBeenCalledWith(pending.checkout!.checkoutUrl);
  expect(readPointIntent('alice')!.purchaseId).toBe(id);
});
it('reuses the persisted key after timeout and remount instead of creating a second intention', async () => {
  vi.mocked(pointsApi.start).mockRejectedValueOnce(new TypeError('network'));
  const navigate = vi.fn();
  const view = mount({ navigateTo: navigate });
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByRole('button', { name: 'Recuperar checkout' });
  const key = readPointIntent('alice')!.key;
  view.unmount();
  mount({ navigateTo: navigate });
  fireEvent.click(await screen.findByRole('button', { name: 'Recuperar checkout' }));
  await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  expect(vi.mocked(pointsApi.start).mock.calls.map((c) => c[1])).toEqual([key, key]);
});
it('return ignores forged payment parameters and polls GET until Billing confirms accreditation', async () => {
  savePointIntent('alice', { packageId, key: 'same', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValueOnce(pending).mockResolvedValue(paid);
  vi.mocked(pointsApi.wallet)
    .mockResolvedValueOnce({ balance: '0', version: '0' })
    .mockResolvedValue({ balance: '550', version: '1' });
  vi.mocked(pointsApi.movements)
    .mockResolvedValueOnce({ data: [], nextCursor: null })
    .mockResolvedValue({ data: [movement], nextCursor: null });
  mount({ returning: true, pollDelay: 5 });
  await screen.findByText('¡Tus puntos fueron acreditados!');
  await screen.findByText('Compra de puntos');
  expect(screen.getByText('550')).toBeInTheDocument();
  expect(pointsApi.start).not.toHaveBeenCalled();
});
it('a return with no saved purchase does not manufacture success or create purchases', async () => {
  render(
    <MemoryRouter initialEntries={['/points/return?status=approved&purchaseId=' + id]}>
      <PointsPage returning />
    </MemoryRouter>,
  );
  await screen.findByText(/No encontramos una compra guardada/);
  expect(pointsApi.purchase).not.toHaveBeenCalled();
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('StrictMode can load and purchase without leaving stale requests or losing the intent', async () => {
  const { StrictMode } = await import('react');
  const navigate = vi.fn();
  render(
    <StrictMode>
      <MemoryRouter>
        <PointsPage navigateTo={navigate} />
      </MemoryRouter>
    </StrictMode>,
  );
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  expect(pointsApi.start).toHaveBeenCalledTimes(1);
});

it('503 preserves the intent and does not automatically repeat a POST', async () => {
  vi.mocked(pointsApi.start).mockRejectedValue(
    new ApiError('unavailable', 503, { code: 'POINT_CHECKOUT_UNAVAILABLE' }, 5),
  );
  mount();
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByText(/tienda no está disponible temporalmente/);
  expect(readPointIntent('alice')).not.toBeNull();
  expect(pointsApi.start).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Recuperar checkout' })).toBeDisabled();
});

it('failed return polling preserves the purchase and permits a manual GET retry', async () => {
  savePointIntent('alice', { packageId, key: 'original', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockRejectedValue(new Error('offline'));
  mount({ returning: true, pollDelay: 5 });
  await screen.findByText(/No pudimos confirmar el resultado/);
  const retry = screen.getByRole('button', { name: 'Consultar estado de compra' });
  await waitFor(() => expect(retry).toBeEnabled());
  vi.mocked(pointsApi.purchase).mockResolvedValue(paid);
  fireEvent.click(retry);
  await screen.findByText('¡Tus puntos fueron acreditados!');
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntent('alice')!.key).toBe('original');
});

it('does not redirect or overwrite a newer intent when another tab changes the purchase', async () => {
  let resolve!: (p: PointPurchase) => void;
  vi.mocked(pointsApi.start).mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const navigate = vi.fn();
  mount({ navigateTo: navigate });
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(1));
  savePointIntent('alice', { packageId, key: 'newer-key' });
  await act(async () => resolve(pending));
  expect(readPointIntent('alice')!.key).toBe('newer-key');
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.getByText(/compra cambió en otra pestaña/)).toBeInTheDocument();
});

it('pending return polling is bounded and never treats returning as payment', async () => {
  savePointIntent('alice', { packageId, key: 'original', purchaseId: id });
  mount({ returning: true, pollDelay: 1 });
  const retry = await screen.findByRole('button', { name: 'Consultar estado de compra' });
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(9));
  await waitFor(() => expect(retry).toBeEnabled());
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(screen.queryByText('¡Tus puntos fueron acreditados!')).not.toBeInTheDocument();
});
it('preserves balance and purchase after connectivity failure and respects Retry-After', async () => {
  vi.mocked(pointsApi.wallet).mockResolvedValue({ balance: '100', version: '1' });
  vi.mocked(pointsApi.start).mockRejectedValue(
    new ApiError('limited', 429, { code: 'POINT_PURCHASE_RATE_LIMITED' }, 60),
  );
  mount();
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByText(/Demasiados intentos/);
  expect(screen.getByRole('button', { name: 'Recuperar checkout' })).toBeDisabled();
  expect(readPointIntent('alice')).not.toBeNull();
  vi.mocked(pointsApi.wallet).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar saldo e historial' }));
  await screen.findByText(/No pudimos actualizar el saldo/);
  expect(screen.getByText('100')).toBeInTheDocument();
});
it('isolates account changes and discards a previous actor checkout response', async () => {
  let resolve!: (p: PointPurchase) => void;
  vi.mocked(pointsApi.start).mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const navigate = vi.fn();
  const view = mount({ navigateTo: navigate });
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(1));
  identity.id = 'bob';
  view.rerender(
    <MemoryRouter>
      <PointsPage navigateTo={navigate} />
    </MemoryRouter>,
  );
  await act(async () => resolve(pending));
  expect(navigate).not.toHaveBeenCalled();
  expect(readPointIntent('bob')).toBeNull();
  expect(screen.queryByLabelText('Estado de tu compra')).not.toBeInTheDocument();
});
it('paginates ledger using the backend cursor without replacing the first page', async () => {
  vi.mocked(pointsApi.movements)
    .mockResolvedValueOnce({ data: [movement], nextCursor: '1' })
    .mockResolvedValue({
      data: [{ ...movement, id: packageId, version: '2', delta: '100', balanceAfter: '650' }],
      nextCursor: null,
    });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Cargar más movimientos' }));
  await waitFor(() => expect(screen.getAllByText('Compra de puntos')).toHaveLength(2));
  expect(pointsApi.movements).toHaveBeenLastCalledWith('1', expect.any(AbortSignal));
});
it.each(['UNCERTAIN', 'REVIEW_REQUIRED', 'EXPIRED', 'REJECTED'] as const)(
  'renders %s without automatically creating another checkout',
  async (status) => {
    savePointIntent('alice', { packageId, key: 'same', purchaseId: id });
    vi.mocked(pointsApi.purchase).mockResolvedValue({
      ...pending,
      reviewRequired: status === 'REVIEW_REQUIRED',
      checkout: { status, checkoutUrl: null },
    });
    mount();
    await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Tu compra en curso')).not.toBeInTheDocument());
    expect(pointsApi.start).not.toHaveBeenCalled();
    expect(screen.queryByText('¡Tus puntos fueron acreditados!')).not.toBeInTheDocument();
  },
);
