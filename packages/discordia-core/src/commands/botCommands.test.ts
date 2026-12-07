import { describe, expect, it } from 'vitest';

import {
  filterBotCommands,
  findBotMember,
  MUSIC_BOT_COMMANDS,
  readCommandQuery,
} from './botCommands';

const names = (commands: { name: string }[]) => commands.map((command) => command.name);

describe('readCommandQuery', () => {
  it('abre con el prefijo solo', () => {
    expect(readCommandQuery('!')).toBe('');
  });

  it('devuelve lo escrito después del prefijo en minúsculas', () => {
    expect(readCommandQuery('!PL')).toBe('pl');
  });

  it('ignora espacios iniciales, como el parser del bot', () => {
    expect(readCommandQuery('   !sk')).toBe('sk');
  });

  it('se cierra cuando empiezan los argumentos', () => {
    expect(readCommandQuery('!play ')).toBeNull();
    expect(readCommandQuery('!play\n')).toBeNull();
  });

  it('no aplica si el prefijo no está al principio', () => {
    expect(readCommandQuery('hola !play')).toBeNull();
    expect(readCommandQuery('')).toBeNull();
  });

  it('respeta un prefijo distinto', () => {
    expect(readCommandQuery('?q', '?')).toBe('q');
    expect(readCommandQuery('!q', '?')).toBeNull();
  });
});

describe('filterBotCommands', () => {
  it('sin texto devuelve todo el catálogo', () => {
    expect(filterBotCommands(MUSIC_BOT_COMMANDS, '')).toHaveLength(MUSIC_BOT_COMMANDS.length);
  });

  it('filtra por prefijo del nombre', () => {
    expect(names(filterBotCommands(MUSIC_BOT_COMMANDS, 'pl'))).toEqual(['play']);
  });

  it('encuentra por alias y lo pone primero si coincide exacto', () => {
    expect(names(filterBotCommands(MUSIC_BOT_COMMANDS, 'p'))).toEqual(['play', 'pause']);
    expect(names(filterBotCommands(MUSIC_BOT_COMMANDS, 's'))).toEqual(['skip', 'stop']);
    expect(names(filterBotCommands(MUSIC_BOT_COMMANDS, 'np'))).toEqual(['nowplaying']);
  });

  it('no repite un comando que coincide por nombre y alias', () => {
    expect(names(filterBotCommands(MUSIC_BOT_COMMANDS, 'q'))).toEqual(['queue']);
  });

  it('sin coincidencias devuelve vacío', () => {
    expect(filterBotCommands(MUSIC_BOT_COMMANDS, 'xyz')).toEqual([]);
  });
});

describe('findBotMember', () => {
  const ana = { id: 'a', name: 'Ana', avatar_url: null };
  const bot = { id: 'b', name: 'MusicBot', avatar_url: null, is_bot: true };

  it('encuentra al miembro con is_bot', () => {
    expect(findBotMember(['a', 'b'], { a: ana, b: bot })).toBe(bot);
  });

  it('null si nadie es bot o los perfiles no llegaron', () => {
    expect(findBotMember(['a'], { a: ana })).toBeNull();
    expect(findBotMember(['b'], {})).toBeNull();
  });
});
