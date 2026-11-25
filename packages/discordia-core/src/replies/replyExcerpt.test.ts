import { describe, expect, it } from 'vitest';

import { replyExcerpt } from './replyExcerpt';

const ANA = 'aaaaaaaa-1111-2222-3333-444444444444';
const ROLE = 'cccccccc-1111-2222-3333-444444444444';

describe('replyExcerpt', () => {
  it('muestra las menciones con nombre y aplana los saltos de línea', () => {
    expect(
      replyExcerpt(
        `hola <@${ANA}>\ny <@&${ROLE}>`,
        { [ANA]: { id: ANA, name: 'Ana', avatar_url: null } },
        {
          [ROLE]: 'Mods',
        },
      ),
    ).toBe('hola @Ana y @Mods');
  });

  it('usa el id corto si el perfil o el rol todavía no se conocen', () => {
    expect(replyExcerpt(`<@${ANA}> <@&${ROLE}>`, {})).toBe('@aaaaaaaa @cccccccc');
  });
});
