import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoleHierarchyList } from './RoleHierarchyList';
import { hierarchyContext } from '../../test/roleFixtures';
import { TestPointerEvent } from '../../test/pointerEvents';

beforeEach(() => vi.stubGlobal('PointerEvent', TestPointerEvent));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const setup = (disabled = false) => {
  const context = hierarchyContext();
  const select = vi.fn(),
    move = vi.fn();
  render(
    <RoleHierarchyList
      roles={context.roles}
      context={context}
      ids={context.roles.map((role) => role.id)}
      selectedId="Superior"
      disabled={disabled}
      canMove={(from, to) => !disabled && from !== to}
      onMove={move}
      onSelect={select}
    />,
  );
  const source = screen.getByRole('button', { name: /^Bajo/ });
  const card = source.closest('li')!;
  const destination = screen.getByRole('button', { name: /^Alto/ }).closest('li')!;
  return { select, move, source, card, destination };
};

it('selects by simple click or a small pointer movement without reordering', () => {
  const { select, move, source, card } = setup();
  fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(source, { clientX: 13, clientY: 13 });
  expect(card).not.toHaveClass('is-dragging');
  fireEvent.pointerUp(source, { clientX: 13, clientY: 13 });
  fireEvent.click(source, { detail: 1 });
  expect(select).toHaveBeenCalledExactlyOnceWith('Bajo');
  expect(move).not.toHaveBeenCalled();
});

it.each(['mouse', 'touch', 'pen'])(
  'drags from the card text with %s after the threshold, without selecting on the residual click',
  (pointerType) => {
    const { select, move, source, card, destination } = setup();
    const text = source.querySelector('strong')!;
    fireEvent.pointerDown(text, { button: 0, pointerType, pointerId: 3, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(text, { pointerType, pointerId: 3, clientX: 10, clientY: 16 });
    expect(card).toHaveClass('is-dragging');
    fireEvent.pointerMove(destination, { pointerType, pointerId: 3, clientX: 10, clientY: 40 });
    expect(destination).toHaveClass('is-drop-target');
    fireEvent.pointerUp(destination, { pointerType, pointerId: 3, clientX: 10, clientY: 40 });
    fireEvent.click(source, { detail: 1 });
    expect(move).toHaveBeenCalledExactlyOnceWith('Bajo', 'Alto');
    expect(select).not.toHaveBeenCalled();
    expect(card).not.toHaveClass('is-dragging');
    // A later, intentional click must still work.
    fireEvent.pointerDown(source, { button: 0 });
    fireEvent.pointerUp(source);
    fireEvent.click(source, { detail: 1 });
    expect(select).toHaveBeenCalledExactlyOnceWith('Bajo');
  },
);

it('can start a drag on the card padding, not only a button or handle', () => {
  const { card, destination, move, select } = setup();
  expect(screen.queryByRole('button', { name: /^Arrastrar/ })).not.toBeInTheDocument();
  fireEvent.pointerDown(card, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(card, { clientX: 20, clientY: 10 });
  fireEvent.pointerUp(destination, { clientX: 20, clientY: 20 });
  expect(move).toHaveBeenCalledExactlyOnceWith('Bajo', 'Alto');
  expect(select).not.toHaveBeenCalled();
});

it('cancels a gesture without reordering or changing the selection', () => {
  const { source, card, move, select } = setup();
  fireEvent.pointerDown(source, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(source, { clientX: 10, clientY: 0 });
  fireEvent.pointerCancel(source);
  fireEvent.click(source, { detail: 1 });
  expect(move).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
  expect(card).not.toHaveClass('is-dragging');
});

it('retains keyboard selection and independent Subir/Bajar controls', async () => {
  const { select, move, source, card } = setup();
  const user = userEvent.setup();
  source.focus();
  await user.keyboard('{Enter}');
  expect(select).toHaveBeenCalledExactlyOnceWith('Bajo');
  const up = screen.getByRole('button', { name: 'Subir Bajo' });
  fireEvent.pointerDown(up, { button: 0 });
  fireEvent.pointerMove(up, { clientX: 30, clientY: 30 });
  expect(card).not.toHaveClass('is-dragging');
  up.focus();
  await user.keyboard('[Space]');
  expect(move).toHaveBeenCalledExactlyOnceWith('Bajo', 'Medio');
  expect(select).toHaveBeenCalledTimes(1);
});

it('uses hit testing under pointer capture instead of treating the captured source as the destination', () => {
  const { card, source, destination, move } = setup();
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hit = vi.fn(() => destination);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
  card.setPointerCapture = vi.fn();
  card.hasPointerCapture = vi.fn(() => true);
  card.releasePointerCapture = vi.fn();
  try {
    fireEvent.pointerDown(source, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(source, { pointerId: 2, clientX: 10, clientY: 20 });
    expect(card.setPointerCapture).toHaveBeenCalledWith(2);
    fireEvent.pointerUp(source, { pointerId: 2, clientX: 10, clientY: 40 });
    expect(hit).toHaveBeenLastCalledWith(10, 40);
    expect(move).toHaveBeenCalledExactlyOnceWith('Bajo', 'Alto');
    expect(card.releasePointerCapture).toHaveBeenCalledWith(2);
  } finally {
    if (original) Object.defineProperty(document, 'elementFromPoint', original);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  }
});

it('Escape cancels a drag without passing the event to the enclosing modal', () => {
  const { source, card, destination, move } = setup();
  fireEvent.pointerDown(source, { button: 0 });
  fireEvent.pointerMove(source, { clientX: 10 });
  expect(card).toHaveClass('is-dragging');
  expect(fireEvent.keyDown(source, { key: 'Escape' })).toBe(false);
  fireEvent.pointerUp(destination);
  expect(move).not.toHaveBeenCalled();
  expect(card).not.toHaveClass('is-dragging');
});

it('does not drag disabled cards or start with a secondary mouse button', () => {
  const { source, card, destination, move } = setup(true);
  fireEvent.pointerDown(card, { button: 0 });
  fireEvent.pointerMove(card, { clientX: 20 });
  fireEvent.pointerUp(destination);
  expect(card).not.toHaveClass('is-movable');
  expect(move).not.toHaveBeenCalled();
  cleanup();
  const enabled = setup();
  fireEvent.pointerDown(enabled.source, { button: 2 });
  fireEvent.pointerMove(enabled.source, { clientX: 20 });
  fireEvent.pointerUp(enabled.destination);
  expect(enabled.move).not.toHaveBeenCalled();
  expect(source).toBeDisabled();
});
