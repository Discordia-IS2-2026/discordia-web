import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MemberRow } from './MemberRow';

const until = new Date(Date.now() + 10 * 60_000).toISOString();
const row = (isTimedOut: boolean) =>
  render(
    <ul>
      <MemberRow
        hasMenu={false}
        isMenuOpen={false}
        isOwner={false}
        isTimedOut={isTimedOut}
        member={{ membershipId: 'm1', userId: 'ana', joinedAt: '', timedOutUntil: until }}
        onOpenMenu={vi.fn()}
        profile={{ id: 'ana', name: 'Ana', avatar_url: null }}
        status="online"
      />
    </ul>,
  );

describe('marca de aislado en la lista de miembros', () => {
  it('muestra el ícono con el tooltip "Aislado hasta …"', () => {
    row(true);
    const badge = document.querySelector('[data-member-timeout]');
    expect(badge).not.toBeNull();
    expect(badge?.getAttribute('title')).toMatch(/^Aislado hasta (las|el) /);
    expect(screen.getByText(/^Aislado hasta/)).toHaveClass('sr-only');
  });

  it('sin aislamiento vigente no muestra nada', () => {
    row(false);
    expect(document.querySelector('[data-member-timeout]')).toBeNull();
  });
});
