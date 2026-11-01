import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { handleArrowNavigation } from './arrowNavigation';
import { Avatar } from './Avatar';
import { initialsOf, toneFor } from './avatarTone';
import { CountBadge } from './Badge';
import { IconButton } from './IconButton';
import { TextField } from './TextField';

describe('primitivos de UI', () => {
  it('IconButton expone su etiqueta como nombre accesible', () => {
    render(<IconButton icon="bell" label="Notificaciones" />);
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeInTheDocument();
  });

  it('el tono del avatar es estable por id y las iniciales respetan el máximo', () => {
    expect(toneFor('user-1')).toBe(toneFor('user-1'));
    expect(initialsOf('Night Coders', 2)).toBe('NC');
    expect(initialsOf('luna')).toBe('L');
    expect(initialsOf('🎨 Design Club')).toBe('🎨');
    expect(initialsOf('   ')).toBe('?');
  });

  it('Avatar es decorativo y usa la imagen cuando la hay', () => {
    const { container } = render(<Avatar name="Luna" src="https://example.com/luna.png" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.com/luna.png');
  });

  it('CountBadge no se muestra en cero y abrevia más de 99', () => {
    const { rerender, container } = render(<CountBadge count={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CountBadge count={140} label="140 sin leer" />);
    expect(screen.getByRole('status', { name: '140 sin leer' })).toHaveTextContent('99+');
  });

  it('TextField asocia etiqueta, mensaje y estado inválido', () => {
    render(<TextField label="Motivo" message="Es obligatorio" state="invalid" />);
    const input = screen.getByLabelText('Motivo');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Es obligatorio');
  });
});

describe('navegación con flechas', () => {
  it('mueve el foco entre los elementos de la lista y respeta Inicio y Fin', async () => {
    const user = userEvent.setup();
    render(
      <nav onKeyDown={(event) => handleArrowNavigation(event, 'a')}>
        <a href="#uno">Uno</a>
        <a href="#dos">Dos</a>
        <a href="#tres">Tres</a>
      </nav>,
    );
    screen.getByRole('link', { name: 'Uno' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: 'Dos' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('link', { name: 'Tres' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: 'Uno' })).toHaveFocus();
  });
});
