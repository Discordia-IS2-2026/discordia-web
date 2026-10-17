import { describe, expect, it } from 'vitest';

import {
  activeMentionQuery,
  applyMention,
  buildMentionToken,
  extractMentionedUserIds,
  filterMentionCandidates,
  isMentioned,
  mentionLabel,
  mentionsUser,
  splitMessageContent,
} from '@discordia/core';

const ANA = 'aaaaaaaa-1111-2222-3333-444444444444';
const BETO = 'bbbbbbbb-1111-2222-3333-444444444444';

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

  it('ignora tokens reservados y malformados', () => {
    expect(splitMessageContent('hola <@&role-1> @everyone <@no-uuid>')).toEqual([
      { type: 'text', value: 'hola <@&role-1> @everyone <@no-uuid>' },
    ]);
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
    expect(mentionLabel(ANA, {})).toBe('aaaaaaaa');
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
});
