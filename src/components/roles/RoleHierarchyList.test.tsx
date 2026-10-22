import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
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
const setup = (disabled = false, onRender = vi.fn()) => {
  const context = hierarchyContext();
  const select = vi.fn(),
    move = vi.fn();
  const view = render(
    <Profiler id="roles" onRender={onRender}>
      <RoleHierarchyList
        roles={context.roles}
        context={context}
        ids={context.roles.map((role) => role.id)}
        selectedId="Superior"
        disabled={disabled}
        canMove={(from, to) => !disabled && from !== to}
        onMove={move}
        onSelect={select}
      />
    </Profiler>,
  );
  const source = screen.getByRole('button', { name: /^Bajo/ });
  const card = source.closest('li')!;
  const destination = screen.getByRole('button', { name: /^Alto/ }).closest('li')!;
  return { select, move, source, card, destination, view, onRender, context };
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

it('shows a non-interactive, screen-reader-hidden card ghost only during an active drag', () => {
  const { source, destination } = setup();
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(source, { clientX: 12, clientY: 12 });
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  fireEvent.pointerMove(source, { clientX: 10, clientY: 20 });
  const ghost = document.querySelector('.role-drag-ghost')!;
  expect(ghost.parentElement).toBe(document.body);
  expect(ghost).toHaveAttribute('aria-hidden', 'true');
  expect(ghost).toHaveTextContent('Bajo');
  expect(ghost).toHaveTextContent('Sin permisos');
  expect(ghost.querySelector('button, input, [tabindex]')).toBeNull();
  expect(source).toHaveAttribute('aria-pressed', 'false');
  fireEvent.pointerUp(destination, { clientX: 10, clientY: 40 });
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
});

it.each(['mouse', 'touch', 'pen'])(
  'tracks %s coordinates with the original grab offset and batches movement without list renders',
  (pointerType) => {
    let paint!: FrameRequestCallback;
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      paint = callback;
      return 42;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const { source, card, onRender } = setup();
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 200,
      left: 100,
      top: 200,
      width: 180,
      height: 72,
      right: 280,
      bottom: 272,
      toJSON: () => ({}),
    });
    fireEvent.pointerDown(source, { pointerType, button: 0, clientX: 130, clientY: 218 });
    fireEvent.pointerMove(source, { pointerType, clientX: 142, clientY: 230 });
    const ghost = document.querySelector<HTMLElement>('.role-drag-ghost')!;
    expect(ghost.style.width).toBe('180px');
    expect(ghost.style.height).toBe('72px');
    expect(ghost.style.transform).toBe('translate3d(112px, 212px, 0)');
    const renders = onRender.mock.calls.length;
    fireEvent.pointerMove(source, { pointerType, clientX: 180, clientY: 300 });
    fireEvent.pointerMove(source, { pointerType, clientX: 190, clientY: 310 });
    expect(request).toHaveBeenCalledTimes(1);
    act(() => paint(16));
    expect(ghost.style.transform).toBe('translate3d(160px, 292px, 0)');
    expect(onRender).toHaveBeenCalledTimes(renders);
    fireEvent.pointerMove(source, { pointerType, clientX: 210, clientY: 330 });
    fireEvent.keyDown(source, { key: 'Escape' });
    expect(cancel).toHaveBeenCalledWith(42);
    expect(document.querySelector('.role-drag-ghost')).toBeNull();
  },
);

it('cancels pending frames, releases pointer capture and removes listeners when unmounted', () => {
  const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(51);
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const remove = vi.spyOn(document, 'removeEventListener');
  const { source, card, view, move } = setup();
  card.setPointerCapture = vi.fn();
  card.hasPointerCapture = vi.fn(() => true);
  card.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(source, { button: 0, pointerId: 4 });
  fireEvent.pointerMove(source, { pointerId: 4, clientX: 10 });
  expect(request).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(cancel).toHaveBeenCalledWith(51);
  expect(card.releasePointerCapture).toHaveBeenCalledWith(4);
  expect(remove).toHaveBeenCalledWith('pointerup', expect.any(Function));
  expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  fireEvent.pointerUp(document.body, { pointerId: 4 });
  expect(move).not.toHaveBeenCalled();
});

it('clears an active overlay and capture when the server changes', () => {
  const { source, card, view, context, move } = setup();
  card.setPointerCapture = vi.fn();
  card.hasPointerCapture = vi.fn(() => true);
  card.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(source, { button: 0, pointerId: 7 });
  fireEvent.pointerMove(source, { pointerId: 7, clientX: 10 });
  expect(document.querySelector('.role-drag-ghost')).not.toBeNull();
  view.rerender(
    <RoleHierarchyList
      roles={context.roles}
      context={{ ...context, serverId: 'another-server' }}
      ids={context.roles.map((role) => role.id)}
      selectedId={null}
      disabled={false}
      canMove={() => true}
      onMove={move}
      onSelect={vi.fn()}
    />,
  );
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  expect(card.releasePointerCapture).toHaveBeenCalledWith(7);
  expect(move).not.toHaveBeenCalled();
});

it('uses a manual top-layer body portal above a modal without moving focus', () => {
  const showDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
  const hideDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover');
  const show = vi.fn(),
    hide = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: show });
  Object.defineProperty(HTMLElement.prototype, 'hidePopover', { configurable: true, value: hide });
  try {
    const { source } = setup();
    source.focus();
    fireEvent.pointerDown(source, { button: 0 });
    fireEvent.pointerMove(source, { clientX: 10 });
    const ghost = document.querySelector('.role-drag-ghost')!;
    expect(ghost.parentElement).toBe(document.body);
    expect(ghost).toHaveAttribute('popover', 'manual');
    expect(ghost).toHaveAttribute('aria-hidden', 'true');
    expect(show).toHaveBeenCalledTimes(1);
    expect(source).toHaveFocus();
    fireEvent.keyDown(source, { key: 'Escape' });
    expect(hide).toHaveBeenCalledTimes(1);
  } finally {
    if (showDescriptor) Object.defineProperty(HTMLElement.prototype, 'showPopover', showDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    if (hideDescriptor) Object.defineProperty(HTMLElement.prototype, 'hidePopover', hideDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
  }
});

it('falls back to a fixed overlay directly inside the dialog rather than the overflowing list', () => {
  const context = hierarchyContext();
  render(
    <dialog open>
      <div style={{ overflow: 'hidden' }}>
        <RoleHierarchyList
          roles={context.roles}
          context={context}
          ids={context.roles.map((role) => role.id)}
          selectedId={null}
          disabled={false}
          canMove={(from, to) => from !== to}
          onMove={vi.fn()}
          onSelect={vi.fn()}
        />
      </div>
    </dialog>,
  );
  const source = screen.getByRole('button', { name: /^Bajo/ });
  fireEvent.pointerDown(source, { button: 0 });
  fireEvent.pointerMove(source, { clientX: 10 });
  const ghost = document.querySelector('.role-drag-ghost')!;
  expect(ghost.parentElement?.tagName).toBe('DIALOG');
  expect(ghost).not.toHaveAttribute('popover');
  fireEvent.pointerCancel(source);
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
});

it('removes gesture listeners and pending painting after a successful drop', () => {
  const remove = vi.spyOn(document, 'removeEventListener');
  vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(91);
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const { source, destination, move } = setup();
  fireEvent.pointerDown(source, { button: 0 });
  fireEvent.pointerMove(source, { clientX: 10 });
  fireEvent.pointerUp(destination, { clientX: 20 });
  expect(move).toHaveBeenCalledExactlyOnceWith('Bajo', 'Alto');
  expect(remove).toHaveBeenCalledWith('pointerup', expect.any(Function));
  expect(remove).toHaveBeenCalledWith('pointercancel', expect.any(Function));
  expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  expect(cancel).toHaveBeenCalledWith(91);
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
});

it.each(['blur', 'resize'])('cancels an active overlay on window %s without reordering', (type) => {
  const { source, move } = setup();
  fireEvent.pointerDown(source, { button: 0 });
  fireEvent.pointerMove(source, { clientX: 10 });
  expect(document.querySelector('.role-drag-ghost')).not.toBeNull();
  fireEvent(window, new Event(type));
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  expect(move).not.toHaveBeenCalled();
});

it('marks the destination edge according to movement direction and clears indicators on cancel', () => {
  const { source, card, destination } = setup();
  fireEvent.pointerDown(source, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(source, { clientX: 0, clientY: 10 });
  fireEvent.pointerMove(destination, { clientX: 0, clientY: 20 });
  expect(destination).toHaveAttribute('data-drop-edge', 'before');
  expect(destination.querySelector('.role-drop-label')).toHaveTextContent('Soltar aquí');
  fireEvent.pointerCancel(source);
  expect(destination).not.toHaveAttribute('data-drop-edge');
  expect(screen.queryByText('Soltar aquí')).not.toBeInTheDocument();
  fireEvent.pointerDown(destination, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(destination, { clientX: 0, clientY: 10 });
  fireEvent.pointerMove(card, { clientX: 0, clientY: 20 });
  expect(card).toHaveAttribute('data-drop-edge', 'after');
  fireEvent.keyDown(destination, { key: 'Escape' });
  expect(document.querySelector('.role-drag-ghost')).toBeNull();
  expect(screen.queryByText('Soltar aquí')).not.toBeInTheDocument();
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
