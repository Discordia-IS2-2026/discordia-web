import { describe, expect, it } from 'vitest';

import {
  activeMentionQuery,
  applyMention,
  applyRoleMention,
  buildMentionToken,
  buildRoleMentionToken,
  extractMentionedRoleIds,
  extractMentionedUserIds,
  filterMentionCandidates,
  filterRoleCandidates,
  isEveryoneMentionQuery,
  isMentioned,
  mentionLabel,
  mentionsUser,
  roleMentionLabel,
  splitMessageContent,
} from '@discordia/core';

const ANA = 'aaaaaaaa-1111-2222-3333-444444444444';
const BETO = 'bbbbbbbb-1111-2222-3333-444444444444';
const ROLE = 'cccccccc-1111-2222-3333-444444444444';
const OTHER_ROLE = 'dddddddd-1111-2222-3333-444444444444';

describe('splitMessageContent', () => {
  it('separa texto y menciones `<@userId>`', () => {
    expect(splitMessageContent(`hola <@${ANA}> y <@${BETO}>!`)).toEqual([
      { type: 'text', value: 'hola ' },
      { type: 'mention', userId: ANA },
      { type: 'text', value: ' y ' },
      { type: 'mention', userId: BETO },
      { type: 'text', value: '!' },
    ]);
  });

  it('normaliza el userId a minúsculas', () => {
    expect(splitMessageContent(`<@${ANA.toUpperCase()}>`)).toEqual([
      { type: 'mention', userId: ANA },
    ]);
  });

  it('ignora tokens malformados y deja @everyone como texto sin flag', () => {
    expect(splitMessageContent('hola <@&role-1> @everyone <@no-uuid>')).toEqual([
      { type: 'text', value: 'hola <@&role-1> @everyone <@no-uuid>' },
    ]);
  });

  it('con `mentionsEveryone` renderiza @everyone como mención (CA3)', () => {
    expect(splitMessageContent('hola @everyone, mirá', undefined, null, undefined, true)).toEqual([
      { type: 'text', value: 'hola ' },
      { type: 'everyone' },
      { type: 'text', value: ', mirá' },
    ]);
    expect(splitMessageContent('@Everyone!', undefined, null, undefined, true)).toEqual([
      { type: 'everyone' },
      { type: 'text', value: '!' },
    ]);
    expect(splitMessageContent(`<@${ANA}> y @everyone`, [ANA], null, undefined, true)).toEqual([
      { type: 'mention', userId: ANA },
      { type: 'text', value: ' y ' },
      { type: 'everyone' },
    ]);
  });

  it('no confunde @everyone pegado a texto o incompleto', () => {
    for (const content of ['foo@everyone', '@everyonefoo', 'hola @every']) {
      expect(splitMessageContent(content, undefined, null, undefined, true)).toEqual([
        { type: 'text', value: content },
      ]);
    }
  });

  it('trata como texto los tokens que no están en `mentions` (no-miembro)', () => {
    expect(splitMessageContent(`hola <@${ANA}>`, [])).toEqual([
      { type: 'text', value: `hola <@${ANA}>` },
    ]);
    expect(splitMessageContent(`hola <@${ANA}>`, [BETO])).toEqual([
      { type: 'text', value: `hola <@${ANA}>` },
    ]);
  });

  it('con `mentions` sólo convierte los ids validados', () => {
    expect(splitMessageContent(`<@${ANA}> y <@${BETO}>`, [ANA])).toEqual([
      { type: 'mention', userId: ANA },
      { type: 'text', value: ` y <@${BETO}>` },
    ]);
  });

  it('renderiza la auto-mención como mención aunque no esté en `mentions`', () => {
    expect(splitMessageContent(`hola <@${ANA}>`, [], ANA)).toEqual([
      { type: 'text', value: 'hola ' },
      { type: 'mention', userId: ANA },
    ]);
    // Un token que no es ni miembro ni el autor sigue siendo texto plano.
    expect(splitMessageContent(`hola <@${ANA}>`, [BETO], BETO)).toEqual([
      { type: 'text', value: `hola <@${ANA}>` },
    ]);
  });

  it('separa las menciones de rol `<@&roleId>` junto a las de usuario', () => {
    expect(splitMessageContent(`<@${ANA}> hola <@&${ROLE}>`, [ANA], null, [ROLE])).toEqual([
      { type: 'mention', userId: ANA },
      { type: 'text', value: ' hola ' },
      { type: 'role', roleId: ROLE },
    ]);
  });

  it('normaliza el roleId a minúsculas', () => {
    expect(splitMessageContent(`<@&${ROLE.toUpperCase()}>`, undefined, null, [ROLE])).toEqual([
      { type: 'role', roleId: ROLE },
    ]);
  });

  it('con `mentionedRoles` sólo convierte los roles validados', () => {
    expect(splitMessageContent(`hola <@&${ROLE}>`, undefined, null, [])).toEqual([
      { type: 'text', value: `hola <@&${ROLE}>` },
    ]);
    expect(splitMessageContent(`hola <@&${ROLE}>`, undefined, null, [OTHER_ROLE])).toEqual([
      { type: 'text', value: `hola <@&${ROLE}>` },
    ]);
    expect(splitMessageContent(`<@&${ROLE}> y <@&${OTHER_ROLE}>`, undefined, null, [ROLE])).toEqual(
      [
        { type: 'role', roleId: ROLE },
        { type: 'text', value: ` y <@&${OTHER_ROLE}>` },
      ],
    );
  });

  it('sin `mentionedRoles` renderiza el rol de forma optimista', () => {
    expect(splitMessageContent(`<@&${ROLE}>`)).toEqual([{ type: 'role', roleId: ROLE }]);
  });
});

describe('isEveryoneMentionQuery', () => {
  it('matchea la consulta vacía y los prefijos de everyone (CA3)', () => {
    for (const query of ['', 'e', 'ev', 'EVERY', 'everyone']) {
      expect(isEveryoneMentionQuery(query)).toBe(true);
    }
  });

  it('no matchea texto que no es prefijo de everyone', () => {
    for (const query of ['everyonefoo', 'ana', 'x']) {
      expect(isEveryoneMentionQuery(query)).toBe(false);
    }
  });
});

describe('activeMentionQuery', () => {
  it('detecta la consulta al inicio del texto', () => {
    expect(activeMentionQuery('@an', 3)).toEqual({ start: 0, query: 'an' });
  });

  it('detecta la consulta tras un espacio', () => {
    expect(activeMentionQuery('hola @an', 8)).toEqual({ start: 5, query: 'an' });
  });

  it('no detecta si el @ no está al inicio de una palabra', () => {
    expect(activeMentionQuery('mail@an', 7)).toBeNull();
  });

  it('no detecta si hay un espacio después del @', () => {
    expect(activeMentionQuery('hola @ an', 9)).toBeNull();
  });
});

describe('filterMentionCandidates', () => {
  const candidates = [
    { userId: ANA, name: 'Ana' },
    { userId: BETO, name: 'Beto' },
  ];

  it('filtra por nombre (sin distinguir mayúsculas)', () => {
    expect(filterMentionCandidates(candidates, 'AN')).toEqual([candidates[0]]);
  });

  it('filtra por prefijo del userId', () => {
    expect(filterMentionCandidates(candidates, 'bbbb')).toEqual([candidates[1]]);
  });

  it('devuelve todos con consulta vacía, hasta el límite', () => {
    expect(filterMentionCandidates(candidates, '', 1)).toEqual([candidates[0]]);
  });
});

describe('applyMention', () => {
  it('reemplaza la consulta por el token y deja el caret después', () => {
    const result = applyMention('hola @an', 5, 8, { userId: ANA, name: 'Ana' });
    expect(result.value).toBe(`hola ${buildMentionToken(ANA)} `);
    expect(result.caret).toBe(5 + buildMentionToken(ANA).length + 1);
  });
});

describe('isMentioned', () => {
  it('detecta al usuario mencionado', () => {
    expect(isMentioned([ANA], ANA)).toBe(true);
    expect(isMentioned([ANA], BETO)).toBe(false);
    expect(isMentioned(undefined, ANA)).toBe(false);
  });
});

describe('mentionsUser', () => {
  it('cuenta las menciones validadas por el backend', () => {
    expect(mentionsUser(`<@${ANA}>`, [ANA], BETO, ANA)).toBe(true);
    expect(mentionsUser(`<@${ANA}>`, [ANA], BETO, BETO)).toBe(false);
  });

  it('cuenta la auto-mención del autor aunque no esté en `mentions`', () => {
    expect(mentionsUser(`<@${ANA}>`, [], ANA, ANA)).toBe(true);
    expect(mentionsUser('hola', [], ANA, ANA)).toBe(false);
  });

  it('no cuenta tokens de no-miembros', () => {
    expect(mentionsUser(`<@${ANA}>`, [], BETO, ANA)).toBe(false);
    expect(mentionsUser(`<@${ANA}>`, [], null, ANA)).toBe(false);
  });
});

describe('mentionLabel', () => {
  it('usa el nombre del perfil o el id corto', () => {
    expect(mentionLabel(ANA, { [ANA]: { id: ANA, name: 'Ana', avatar_url: null } })).toBe('Ana');
    expect(mentionLabel(ANA, {})).toBe('Usuario desconocido');
  });
});

describe('extractMentionedRoleIds', () => {
  it('extrae, normaliza y deduplica los ids de rol', () => {
    expect(
      extractMentionedRoleIds(`<@&${ROLE}> y <@&${ROLE.toUpperCase()}> y <@&${OTHER_ROLE}>`),
    ).toEqual([ROLE, OTHER_ROLE]);
  });

  it('ignora usuarios, @everyone y tokens inválidos', () => {
    expect(extractMentionedRoleIds(`<@${ANA}> @everyone <@&role-1>`)).toEqual([]);
  });
});

describe('filterRoleCandidates', () => {
  const roles = [
    { roleId: ROLE, name: 'Moderadores' },
    { roleId: OTHER_ROLE, name: 'Staff' },
  ];

  it('filtra por nombre (sin distinguir mayúsculas)', () => {
    expect(filterRoleCandidates(roles, 'MOD')).toEqual([roles[0]]);
  });

  it('filtra por prefijo del roleId', () => {
    expect(filterRoleCandidates(roles, 'dddd')).toEqual([roles[1]]);
  });

  it('devuelve todos con consulta vacía, hasta el límite', () => {
    expect(filterRoleCandidates(roles, '', 1)).toEqual([roles[0]]);
  });
});

describe('applyRoleMention', () => {
  it('reemplaza la consulta por el token de rol y deja el caret después', () => {
    const result = applyRoleMention('hola @mod', 5, 9, { roleId: ROLE, name: 'Moderadores' });
    expect(result.value).toBe(`hola ${buildRoleMentionToken(ROLE)} `);
    expect(result.caret).toBe(5 + buildRoleMentionToken(ROLE).length + 1);
  });
});

describe('roleMentionLabel', () => {
  it('usa el nombre del rol o el id corto', () => {
    expect(roleMentionLabel(ROLE, { [ROLE]: 'Moderadores' })).toBe('Moderadores');
    expect(roleMentionLabel(ROLE, {})).toBe('cccccccc');
  });
});

describe('extractMentionedUserIds', () => {
  it('extrae, normaliza y deduplica los ids', () => {
    expect(extractMentionedUserIds(`<@${ANA}> y <@${ANA.toUpperCase()}> y <@${BETO}>`)).toEqual([
      ANA,
      BETO,
    ]);
  });

  it('ignora tokens reservados y sin menciones devuelve []', () => {
    expect(extractMentionedUserIds('hola <@&role-1> @everyone')).toEqual([]);
  });

  it('ignora las menciones de rol', () => {
    expect(extractMentionedUserIds(`<@&${ROLE}> <@${ANA}>`)).toEqual([ANA]);
  });
});
