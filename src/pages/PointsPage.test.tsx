import { act, fireEvent, render, screen, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@discordia/core';
import type * as Core from '@discordia/core';
import { pointsApi } from '../services/api/points';
import type { PointPurchase } from '../services/api/points';
import {
  savePointIntent,
  readPointIntent,
  readPointIntents,
  saveIndependentPointIntent,
} from '../features/points/pointStoreState';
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
  vi.spyOn(window, 'open').mockImplementation(
    () =>
      ({
        opener: window,
        document: { title: '' },
        location: { replace: vi.fn() },
        closed: false,
        close: vi.fn(),
      }) as unknown as Window,
  );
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
  vi.spyOn(pointsApi, 'purchases').mockResolvedValue({ data: [], nextCursor: null });
  vi.spyOn(pointsApi, 'purchase').mockResolvedValue(pending);
  vi.spyOn(pointsApi, 'start').mockResolvedValue(pending);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('centers a bounded inner column inside a full-width scroll region without redundant navigation', async () => {
  mount();
  const scroll = screen.getByRole('region', { name: 'Tienda de puntos' });
  expect(scroll).toHaveClass('w-full', 'min-w-0', 'overflow-y-auto');
  expect(scroll).not.toHaveClass('max-w-5xl', 'self-center');
  const content = screen
    .getByRole('heading', { name: 'Tienda de puntos' })
    .closest('header')!.parentElement;
  expect(content).toHaveClass('mx-auto', 'w-full', 'max-w-5xl');
  expect(content?.parentElement).toBe(scroll);
  expect(screen.queryByRole('link', { name: 'Volver a Discordia' })).not.toBeInTheDocument();
  expect(screen.queryByText('Discordia', { exact: true })).not.toBeInTheDocument();
  await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
});
it('reserves a detached checkout tab before POST and closes it after an ambiguous failure', async () => {
  vi.mocked(pointsApi.start).mockImplementation(async () => {
    expect(window.open).toHaveBeenCalledOnce();
    expect(vi.mocked(window.open).mock.results[0].value.opener).toBeNull();
    throw new Error('timeout');
  });
  const original = window.location.href;
  mount();
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByText(/No pudimos confirmar el resultado/);
  const tab = vi.mocked(window.open).mock.results[0].value as Window;
  expect(tab.close).toHaveBeenCalledOnce();
  expect(tab.location.replace).not.toHaveBeenCalled();
  expect(readPointIntent('alice')).not.toBeNull();
  expect(window.location.href).toBe(original);
});

it('allows retrying a blocked popup without creating a purchase until opening succeeds', async () => {
  vi.mocked(window.open).mockReturnValueOnce(null);
  mount();
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByText(/Permití abrir nuevas pestañas/);
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(buy).toBeEnabled();
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledOnce());
  const tab = vi.mocked(window.open).mock.results[1].value as Window;
  await waitFor(() =>
    expect(tab.location.replace).toHaveBeenCalledWith(pending.checkout!.checkoutUrl),
  );
  expect(tab.opener).toBeNull();
  expect(tab.close).not.toHaveBeenCalled();
});

it('checks a pending purchase once on resume and refreshes the credited wallet once', async () => {
  savePointIntent('alice', { packageId, key: 'existing', purchaseId: id });
  mount();
  await screen.findByRole('button', { name: 'Consultar estado' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Consultar estado' })).toBeEnabled(),
  );
  vi.mocked(pointsApi.purchase).mockClear().mockResolvedValue(paid);
  vi.mocked(pointsApi.wallet).mockClear().mockResolvedValue({ balance: '550', version: '1' });
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await screen.findByText('¡Compra exitosa!');
  await within(screen.getByRole('region', { name: 'Tu saldo' })).findByText('550');
  expect(pointsApi.purchase).toHaveBeenCalledOnce();
  expect(pointsApi.wallet).toHaveBeenCalledOnce();
  expect(pointsApi.start).not.toHaveBeenCalled();
});
it('starts history collapsed, supports keyboard activation and keeps its state and scroll on refresh', async () => {
  const user = userEvent.setup();
  vi.mocked(pointsApi.movements).mockResolvedValue({ data: [movement], nextCursor: null });
  mount();
  const header = screen.getByRole('button', { name: 'Historial de movimientos' });
  expect(header).toHaveAttribute('aria-expanded', 'false');
  const panel = document.getElementById(header.getAttribute('aria-controls')!)!;
  expect(panel).not.toBeVisible();
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  expect(panel).toHaveClass('max-h-[400px]', 'overflow-y-auto');
  expect(panel).not.toContainElement(header);
  await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  header.focus();
  await user.keyboard('{Enter}');
  expect(header).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('listitem')).toBeVisible();
  panel.scrollTop = 40;
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  expect(header).toHaveAttribute('aria-expanded', 'true');
  expect(document.getElementById('point-movements-panel')).toBe(panel);
  expect(panel.scrollTop).toBe(40);
  header.focus();
  await user.keyboard(' ');
  expect(header).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  expect(header).toHaveAttribute('aria-expanded', 'false');
  expect(panel).not.toBeVisible();
});

it('sorts the catalog by price, renders real bonuses and keeps purchase buttons uniform', async () => {
  const base = {
    id: packageId,
    code: 'base',
    name: 'Básico',
    points: '100',
    amountMinor: '100000',
    currency: 'ARS',
  };
  vi.mocked(pointsApi.packages).mockResolvedValue([
    { ...base, id, name: 'Máximo', points: '2600', amountMinor: '2000000' },
    {
      ...base,
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Popular',
      points: '550',
      amountMinor: '500000',
    },
    base,
  ]);
  mount();
  await screen.findByRole('heading', { name: 'Básico' });
  const cards = screen.getAllByRole('article');
  expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
    'Básico',
    'Popular',
    'Máximo',
  ]);
  expect(cards.map((card) => within(card).getByRole('button').textContent)).toEqual([
    'Comprar',
    'Comprar',
    'Comprar',
  ]);
  expect(within(cards[1]).getByText('+10 % de puntos extra')).toBeInTheDocument();
  expect(within(cards[2]).getByText('+30 % de puntos extra')).toBeInTheDocument();
  expect(within(cards[0]).queryByText(/puntos extra/)).not.toBeInTheDocument();
});

it('dismisses confirmed success and can buy the same package again using a fresh key, once only', async () => {
  savePointIntent('alice', { packageId, key: 'paid-key', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValue(paid);
  const navigate = vi.fn();
  mount({ navigateTo: navigate });
  await screen.findByText('¡Compra exitosa!');
  expect(screen.getByText('550 puntos acreditados en tu cuenta.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Consultar estado' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  expect(screen.queryByLabelText('Estado de tu compra')).not.toBeInTheDocument();
  const buy = screen.getByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(1));
  expect(vi.mocked(pointsApi.start).mock.calls[0][1]).not.toBe('paid-key');
  await waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  expect(readPointIntent('alice')?.key).not.toBe('paid-key');
});

it('allows choosing another package after an authoritative terminal purchase', async () => {
  savePointIntent('alice', { packageId, key: 'finished-key', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValue({ ...pending, status: 'EXPIRED' });
  const another = '33333333-3333-4333-8333-333333333333';
  vi.mocked(pointsApi.packages).mockResolvedValue([
    {
      id: another,
      code: 'other',
      name: 'Otro paquete',
      points: '100',
      amountMinor: '100000',
      currency: 'ARS',
    },
  ]);
  vi.mocked(pointsApi.start).mockResolvedValue({ ...pending, id: another, packageId: another });
  mount({ navigateTo: vi.fn() });
  const buy = await screen.findByRole('button', { name: 'Comprar Otro paquete' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledOnce());
  expect(vi.mocked(pointsApi.start).mock.calls[0][0]).toBe(another);
  expect(vi.mocked(pointsApi.start).mock.calls[0][1]).not.toBe('finished-key');
});

it.each([
  { ...paid, creditedAt: null },
  { ...paid, reviewRequired: true },
  { ...paid, checkout: { status: 'REVIEW_REQUIRED' as const, checkoutUrl: null } },
])(
  'allows an independent purchase without treating an unresolved operation as successful ($creditedAt/$reviewRequired)',
  async (purchase) => {
    savePointIntent('alice', { packageId, key: 'original', purchaseId: id });
    vi.mocked(pointsApi.purchase).mockResolvedValue(purchase);
    mount();
    await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Comprar Oferta dinámica' })).toBeEnabled(),
    );
    expect(screen.queryByText('¡Compra exitosa!')).not.toBeInTheDocument();
    expect(pointsApi.start).not.toHaveBeenCalled();
    expect(readPointIntent('alice')?.key).toBe('original');
  },
);

it('refreshes the balance in place without replacing previous data with a loading message', async () => {
  vi.mocked(pointsApi.wallet).mockResolvedValue({ balance: '123', version: '1' });
  mount();
  const balance = await screen.findByRole('region', { name: 'Tu saldo' });
  await within(balance).findByText('123');
  let resolve!: (value: { balance: string; version: string }) => void;
  vi.mocked(pointsApi.wallet).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const refresh = within(balance).getByRole('button', { name: 'Actualizar' });
  const buy = screen.getByRole('button', { name: 'Comprar Oferta dinámica' });
  const buyContent = buy.innerHTML;
  const buyClasses = buy.className;
  fireEvent.click(refresh);
  expect(refresh).toBeDisabled();
  expect(balance).toHaveAttribute('aria-busy', 'true');
  expect(within(balance).getByText('123')).toBeInTheDocument();
  expect(within(balance).queryByText('Consultando…')).not.toBeInTheDocument();
  expect(refresh.querySelector('svg')).toHaveClass('animate-spin');
  expect(buy).toBeEnabled();
  expect(buy).not.toHaveAttribute('aria-busy', 'true');
  expect(buy.innerHTML).toBe(buyContent);
  expect(buy.className).toBe(buyClasses);
  await act(async () => resolve({ balance: '150', version: '2' }));
  expect(within(balance).getByText('150')).toBeInTheDocument();
  expect(refresh).toBeEnabled();
});

it('continues the existing checkout in a detached tab without a POST or a new key', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  const resume = await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  await waitFor(() => expect(resume).toBeEnabled());
  fireEvent.click(resume);
  const tab = vi.mocked(window.open).mock.results[0].value as Window;
  expect(tab.opener).toBeNull();
  expect(tab.location.replace).toHaveBeenCalledWith(pending.checkout!.checkoutUrl);
  expect(tab.close).not.toHaveBeenCalled();
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntent('alice')).toEqual({ packageId, key: 'pending-key', purchaseId: id });
});

it('preserves the existing checkout when its popup is blocked and can retry without POST', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  const resume = await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  await waitFor(() => expect(resume).toBeEnabled());
  vi.mocked(window.open).mockReturnValueOnce(null);
  fireEvent.click(resume);
  await screen.findByText(/Permití abrir nuevas pestañas/);
  expect(readPointIntent('alice')?.key).toBe('pending-key');
  fireEvent.click(resume);
  const tab = vi.mocked(window.open).mock.results[1].value as Window;
  expect(tab.location.replace).toHaveBeenCalledWith(pending.checkout!.checkoutUrl);
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('can continue an existing operation without overwriting another tab intention', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  const resume = await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  await waitFor(() => expect(resume).toBeEnabled());
  savePointIntent('alice', { packageId, key: 'newer-key' });
  fireEvent.click(resume);
  expect(window.open).toHaveBeenCalledOnce();
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntent('alice')?.key).toBe('newer-key');
  expect(readPointIntents('alice').map((i) => i.key)).toEqual(['pending-key', 'newer-key']);
});

it('keeps buying text and layout while only the selected checkout shows an overlay spinner', async () => {
  let resolve!: (value: PointPurchase) => void;
  vi.mocked(pointsApi.start).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  mount();
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  const classes = buy.className;
  fireEvent.click(buy);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledOnce());
  expect(buy).toHaveTextContent(/^Comprar$/);
  expect(buy).toHaveAttribute('aria-busy', 'true');
  expect(buy.className).toBe(classes);
  expect(buy.querySelector('.animate-spin')).toHaveClass('absolute');
  expect(screen.getByRole('button', { name: 'Actualizar' })).not.toBeDisabled();
  await act(async () => resolve(pending));
});

it('does not reuse a previous success when a new purchase times out', async () => {
  savePointIntent('alice', { packageId, key: 'paid-key', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValue(paid);
  vi.mocked(pointsApi.start).mockRejectedValue(new Error('offline'));
  mount();
  await screen.findByText('¡Compra exitosa!');
  const buy = screen.getByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByText(/No pudimos confirmar el resultado/);
  expect(screen.getByText('¡Compra exitosa!')).toBeInTheDocument();
  const uncertain = screen
    .getAllByRole('region', { name: 'Estado de tu compra' })
    .find((card) => within(card).queryByRole('button', { name: 'Retomar pago' }))!;
  expect(within(uncertain).queryByText('¡Compra exitosa!')).not.toBeInTheDocument();
  expect(buy).toBeEnabled();
  const nextKey = readPointIntent('alice')!.key;
  expect(nextKey).not.toBe('paid-key');
  fireEvent.click(screen.getByRole('button', { name: 'Retomar pago' }));
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(2));
  expect(vi.mocked(pointsApi.start).mock.calls.map((call) => call[1])).toEqual([nextKey, nextKey]);
});

it('persists dismissal across remount and refresh while retaining access through a closed pending section', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  const first = mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Consultar estado' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  expect(screen.queryByRole('region', { name: 'Estado de tu compra' })).not.toBeInTheDocument();
  const archived = screen.getByRole('button', { name: /^Compras pendientes/ });
  expect(archived).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('button', { name: 'Consultar estado' })).not.toBeInTheDocument();
  expect(readPointIntent('alice')).toEqual({ packageId, key: 'pending-key', purchaseId: id });
  first.unmount();
  mount();
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(2));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(screen.queryByRole('region', { name: 'Estado de tu compra' })).not.toBeInTheDocument();
  const header = screen.getByRole('button', { name: /^Compras pendientes/ });
  expect(header).toHaveAttribute('aria-expanded', 'false');
  header.focus();
  await userEvent.setup().keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Consultar estado' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continuar en Mercado Pago' })).toBeVisible();
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('retains dismissal after logout and login but never applies it to another account', async () => {
  savePointIntent('alice', { packageId, key: 'alice-key', purchaseId: id });
  const first = mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  first.unmount();
  identity.id = '';
  const loggedOut = mount();
  expect(screen.queryByRole('region', { name: 'Tienda de puntos' })).not.toBeInTheDocument();
  loggedOut.unmount();
  identity.id = 'bob';
  savePointIntent('bob', { packageId, key: 'bob-key', purchaseId: id });
  const other = mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  expect(screen.getByRole('region', { name: 'Estado de tu compra' })).toBeVisible();
  other.unmount();
  identity.id = 'alice';
  mount();
  await screen.findByRole('button', { name: /^Compras pendientes/ });
  expect(screen.queryByRole('region', { name: 'Estado de tu compra' })).not.toBeInTheDocument();
});

it('shows late accreditation after dismissal without another POST', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Consultar estado' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  vi.mocked(pointsApi.purchase).mockResolvedValue(paid);
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await screen.findByText('¡Compra exitosa!');
  expect(screen.queryByRole('button', { name: /^Compras pendientes/ })).not.toBeInTheDocument();
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntent('alice')?.key).toBe('pending-key');
});

it('does not inherit an older purchase dismissal for a new purchase of the same package', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  const first = mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  first.unmount();
  const nextId = '33333333-3333-4333-8333-333333333333';
  savePointIntent('alice', { packageId, key: 'new-key', purchaseId: nextId });
  vi.mocked(pointsApi.purchase).mockResolvedValue({ ...pending, id: nextId });
  mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  expect(screen.getByRole('region', { name: 'Estado de tu compra' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Cerrar aviso de compra' })).toBeVisible();
});

it('does not pretend dismissal was persisted when local storage rejects the write', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  expect(screen.getByText(/No pudimos guardar tu preferencia/)).toBeVisible();
  expect(screen.getByRole('region', { name: 'Estado de tu compra' })).toBeVisible();
  expect(readPointIntent('alice')?.key).toBe('pending-key');
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('manages multiple dismissed pending purchases individually and preserves the other card during a read', async () => {
  const otherId = '33333333-3333-4333-8333-333333333333';
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: id });
  saveIndependentPointIntent('alice', { packageId, key: 'b', purchaseId: otherId });
  const other = {
    ...pending,
    id: otherId,
    packageName: 'Compra anterior',
    checkout: {
      status: 'READY' as const,
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORD456',
    },
  };
  vi.mocked(pointsApi.purchase).mockImplementation(async (purchaseId) =>
    purchaseId === id ? pending : other,
  );
  mount();
  await screen.findByRole('button', { name: /Compra pendiente.*Compra anterior/ });
  const cards = screen.getAllByRole('region', { name: 'Estado de tu compra' });
  cards.forEach((card) =>
    fireEvent.click(within(card).getByRole('button', { name: 'Cerrar aviso de compra' })),
  );
  const archived = screen.getByRole('button', { name: /^Compras pendientes/ });
  expect(archived).toHaveTextContent('(2)');
  expect(archived).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('button', { name: 'Consultar estado' })).not.toBeInTheDocument();
  fireEvent.click(archived);
  const saved = screen.getAllByRole('region', { name: 'Compra guardada' });
  const first = saved.find((card) => within(card).queryByText(/Oferta dinámica/))!;
  const second = saved.find((card) => within(card).queryByText(/Compra anterior/))!;
  fireEvent.click(within(second).getByRole('button', { name: 'Continuar en Mercado Pago' }));
  const tab = vi.mocked(window.open).mock.results[0].value as Window;
  expect(tab.opener).toBeNull();
  expect(tab.location.replace).toHaveBeenCalledWith(other.checkout.checkoutUrl);
  expect(pointsApi.start).not.toHaveBeenCalled();
  let finish!: (value: PointPurchase) => void;
  vi.mocked(pointsApi.purchase)
    .mockClear()
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done;
        }),
    );
  const unchanged = second.innerHTML;
  const check = within(first).getByRole('button', { name: 'Consultar estado' });
  fireEvent.click(check);
  fireEvent.click(check);
  expect(check).toHaveAttribute('aria-busy', 'true');
  expect(second.innerHTML).toBe(unchanged);
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  await act(async () => finish(paid));
  await screen.findByText('¡Compra exitosa!');
  expect(screen.getByRole('button', { name: /^Compras pendientes/ })).toHaveTextContent('(1)');
  expect(readPointIntents('alice')).toHaveLength(2);
});

it('drops a previous account read even when its response arrives after switching sessions', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: id });
  let finish!: (value: PointPurchase) => void;
  vi.mocked(pointsApi.purchase).mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  const view = mount();
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  identity.id = 'bob';
  view.rerender(
    <MemoryRouter>
      <PointsPage />
    </MemoryRouter>,
  );
  await act(async () => finish(paid));
  expect(screen.queryByText('¡Compra exitosa!')).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Estado de tu compra' })).not.toBeInTheDocument();
  expect(readPointIntents('bob')).toEqual([]);
  expect(readPointIntents('alice')).toHaveLength(1);
});

it('keeps a pending summary visible when collapsed and permits a distinct new purchase', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  await screen.findByRole('button', { name: 'Consultar estado' });
  const card = screen.getByRole('region', { name: 'Estado de tu compra' });
  const header = within(card).getByRole('button', { name: /Compra pendiente/ });
  expect(header).toHaveTextContent('Oferta dinámica');
  expect(header).toHaveTextContent('550 puntos');
  expect(header).toHaveTextContent(/5\.000/);
  expect(within(card).queryByRole('button', { name: 'Cancelar compra' })).not.toBeInTheDocument();
  fireEvent.click(header);
  expect(header).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('button', { name: 'Consultar estado' })).not.toBeInTheDocument();
  expect(header).toBeVisible();
  expect(screen.getByRole('button', { name: 'Cerrar aviso de compra' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Comprar Oferta dinámica' })).toBeEnabled();
  header.focus();
  await userEvent.setup().keyboard('{Enter}');
  expect(header).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', { name: 'Consultar estado' })).toBeInTheDocument();
  expect(readPointIntent('alice')?.key).toBe('pending-key');
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('keeps the pending card collapsed and its snapshot stable during failed refreshes', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  const header = await screen.findByRole('button', { name: /Compra pendiente.*Oferta dinámica/ });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  fireEvent.click(header);
  vi.mocked(pointsApi.purchase).mockRejectedValue(new Error('offline'));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await screen.findByText(/No pudimos confirmar el resultado/);
  expect(header).toHaveAttribute('aria-expanded', 'false');
  expect(header).toHaveTextContent('550 puntos');
  expect(header).toHaveTextContent(/5\.000/);
  expect(readPointIntent('alice')?.key).toBe('pending-key');
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('recovers an uncertain checkout with the original idempotency key, not a new purchase', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValue({
    ...pending,
    checkout: { status: 'UNCERTAIN', checkoutUrl: null },
  });
  mount({ navigateTo: vi.fn() });
  const resume = await screen.findByRole('button', { name: 'Retomar pago' });
  await waitFor(() => expect(resume).toBeEnabled());
  fireEvent.click(resume);
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledOnce());
  expect(vi.mocked(pointsApi.start).mock.calls[0].slice(0, 2)).toEqual([packageId, 'pending-key']);
});

it('does not resume a ready checkout when Billing no longer provides a payment URL', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockResolvedValue({
    ...pending,
    checkout: { status: 'READY', checkoutUrl: null },
  });
  mount();
  const card = await screen.findByRole('region', { name: 'Estado de tu compra' });
  await waitFor(() =>
    expect(within(card).getByRole('button', { name: 'Continuar en Mercado Pago' })).toBeDisabled(),
  );
  expect(within(card).queryByRole('button', { name: 'Cancelar compra' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Comprar Oferta dinámica' })).toBeEnabled();
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(window.open).not.toHaveBeenCalled();
});

it('keeps the card and actions in place while checking and only unlocks purchases on confirmation', async () => {
  savePointIntent('alice', { packageId, key: 'pending-key', purchaseId: id });
  mount();
  const check = await screen.findByRole('button', { name: 'Consultar estado' });
  await waitFor(() => expect(check).toBeEnabled());
  const resume = screen.getByRole('button', { name: 'Continuar en Mercado Pago' });
  const resumeContent = resume.innerHTML;
  const checkIcon = check.querySelector('svg');
  let resolve!: (value: PointPurchase) => void;
  vi.mocked(pointsApi.purchase).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  fireEvent.click(check);
  expect(check).toBeDisabled();
  expect(check).toHaveAttribute('aria-busy', 'true');
  expect(check.querySelector('svg')).toBe(checkIcon);
  expect(check.textContent).toBe('Consultar estado');
  expect(check.querySelector('svg')).toHaveClass('animate-spin');
  expect(resume.innerHTML).toBe(resumeContent);
  expect(resume).not.toHaveAttribute('aria-busy', 'true');
  expect(
    screen.getByText(
      'Tu compra está pendiente. Los puntos se acreditarán cuando se confirme el pago.',
    ),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continuar en Mercado Pago' })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Compra pendiente/ })).toHaveTextContent('550 puntos');
  expect(screen.getByRole('button', { name: 'Comprar Oferta dinámica' })).toBeEnabled();
  fireEvent.click(check);
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(2));
  await act(async () => resolve(paid));
  await screen.findByText('¡Compra exitosa!');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Comprar Oferta dinámica' })).toBeEnabled(),
  );
  expect(screen.queryByRole('button', { name: 'Cancelar compra' })).not.toBeInTheDocument();
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('renders newest loaded movements first with signed colors and unchanged historical balances', async () => {
  vi.mocked(pointsApi.movements).mockResolvedValue({
    data: [
      movement,
      {
        ...movement,
        id: packageId,
        version: '2',
        delta: '-25',
        balanceAfter: '525',
        type: 'COMPENSATION',
      },
    ],
    nextCursor: null,
  });
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Historial de movimientos' }));
  await screen.findByText('Ajuste de puntos');
  const rows = screen.getAllByRole('listitem');
  expect(within(rows[0]).getByText('-25 puntos')).toHaveClass('text-danger-300');
  expect(within(rows[0]).getByText('Saldo: 525')).toBeInTheDocument();
  expect(within(rows[1]).getByText('+550 puntos')).toHaveClass('text-success-300');
  expect(within(rows[1]).getByText('Saldo: 550')).toBeInTheDocument();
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
it('ignores the second click of a native double click even after a fast checkout response', async () => {
  const nextId = '33333333-3333-4333-8333-333333333333';
  vi.mocked(pointsApi.start)
    .mockResolvedValueOnce(pending)
    .mockResolvedValueOnce({ ...pending, id: nextId });
  mount({ navigateTo: vi.fn() });
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  fireEvent.click(buy, { detail: 1 });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy, { detail: 2 });
  expect(pointsApi.start).toHaveBeenCalledOnce();
  fireEvent.click(buy, { detail: 1 });
  await waitFor(() => expect(pointsApi.start).toHaveBeenCalledTimes(2));
  expect(vi.mocked(pointsApi.start).mock.calls[0][1]).not.toBe(
    vi.mocked(pointsApi.start).mock.calls[1][1],
  );
});
it('reuses the persisted key after timeout and remount instead of creating a second intention', async () => {
  vi.mocked(pointsApi.start).mockRejectedValueOnce(new TypeError('network'));
  const navigate = vi.fn();
  const view = mount({ navigateTo: navigate });
  const buy = await screen.findByRole('button', { name: 'Comprar Oferta dinámica' });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.click(buy);
  await screen.findByRole('button', { name: 'Retomar pago' });
  const key = readPointIntent('alice')!.key;
  view.unmount();
  mount({ navigateTo: navigate });
  fireEvent.click(await screen.findByRole('button', { name: 'Retomar pago' }));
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
  await screen.findByText('¡Compra exitosa!');
  fireEvent.click(screen.getByRole('button', { name: 'Historial de movimientos' }));
  await screen.findByText('Compra de puntos');
  expect(
    within(screen.getByRole('region', { name: 'Tu saldo' })).getByText('550'),
  ).toBeInTheDocument();
  expect(pointsApi.start).not.toHaveBeenCalled();
});
it('a return with no saved purchase does not manufacture success or create purchases', async () => {
  render(
    <MemoryRouter initialEntries={['/points/return?status=approved&purchaseId=' + id]}>
      <PointsPage returning />
    </MemoryRouter>,
  );
  await screen.findByText(/No encontramos compras para esta cuenta/);
  expect(pointsApi.purchase).not.toHaveBeenCalled();
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('recovers pending checkouts from Billing on a new device and keeps dismissals after subsequent list refreshes', async () => {
  vi.mocked(pointsApi.purchases).mockResolvedValue({
    data: [{ ...pending, idempotencyKey: 'another-device-key' }],
    nextCursor: null,
  });
  const navigate = vi.fn();
  const view = mount({ navigateTo: navigate });
  const resume = await screen.findByRole('button', { name: 'Continuar en Mercado Pago' });
  expect(readPointIntents('alice')).toEqual([
    { packageId, key: 'another-device-key', purchaseId: id },
  ]);
  fireEvent.click(resume);
  expect(navigate).toHaveBeenCalledWith(pending.checkout!.checkoutUrl);
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(pointsApi.purchase).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de compra' }));
  expect(screen.getByRole('button', { name: /^Compras pendientes/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  view.unmount();
  mount({ navigateTo: navigate });
  await waitFor(() => expect(pointsApi.purchases).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('region', { name: 'Estado de tu compra' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Compras pendientes/ }));
  expect(screen.getByRole('button', { name: 'Continuar en Mercado Pago' })).toBeVisible();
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
  expect(screen.getByRole('button', { name: 'Retomar pago' })).toBeDisabled();
});

it('failed return polling preserves the purchase and permits a manual GET retry', async () => {
  savePointIntent('alice', { packageId, key: 'original', purchaseId: id });
  vi.mocked(pointsApi.purchase).mockRejectedValue(new Error('offline'));
  mount({ returning: true, pollDelay: 5 });
  await screen.findByText(/No pudimos confirmar el resultado/);
  const retry = screen.getByRole('button', { name: 'Consultar estado' });
  await waitFor(() => expect(retry).toBeEnabled());
  vi.mocked(pointsApi.purchase).mockResolvedValue(paid);
  fireEvent.click(retry);
  await screen.findByText('¡Compra exitosa!');
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntent('alice')!.key).toBe('original');
});

it('keeps an in-flight checkout and a newer tab intention independently', async () => {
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
  expect(navigate).toHaveBeenCalledWith(pending.checkout!.checkoutUrl);
  expect(readPointIntents('alice')).toHaveLength(2);
});

it('pending return polling is bounded and never treats returning as payment', async () => {
  savePointIntent('alice', { packageId, key: 'original', purchaseId: id });
  mount({ returning: true, pollDelay: 1 });
  const retry = await screen.findByRole('button', { name: 'Consultar estado' });
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(9));
  await waitFor(() => expect(retry).toBeEnabled());
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(screen.queryByText('¡Compra exitosa!')).not.toBeInTheDocument();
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
  expect(screen.getByRole('button', { name: 'Retomar pago' })).toBeDisabled();
  expect(readPointIntent('alice')).not.toBeNull();
  vi.mocked(pointsApi.wallet).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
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
  fireEvent.click(screen.getByRole('button', { name: 'Historial de movimientos' }));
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
    expect(screen.queryByText('¡Compra exitosa!')).not.toBeInTheDocument();
  },
);
