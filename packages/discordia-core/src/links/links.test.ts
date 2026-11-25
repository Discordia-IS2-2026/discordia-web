import { describe, expect, it } from 'vitest';

import { splitLinks } from './links';

describe('splitLinks', () => {
  it('deja el texto sin URLs tal cual', () => {
    expect(splitLinks('hola mundo')).toEqual([{ type: 'text', value: 'hola mundo' }]);
    expect(splitLinks('')).toEqual([{ type: 'text', value: '' }]);
  });

  it('separa las URLs http(s) del texto', () => {
    expect(splitLinks('mirá https://github.com/a?b=1 y http://x.org')).toEqual([
      { type: 'text', value: 'mirá ' },
      { type: 'link', url: 'https://github.com/a?b=1' },
      { type: 'text', value: ' y ' },
      { type: 'link', url: 'http://x.org' },
    ]);
  });

  it('la puntuación final y un paréntesis sin abrir quedan como texto', () => {
    expect(splitLinks('(ver https://x.com/a), ¿no?')).toEqual([
      { type: 'text', value: '(ver ' },
      { type: 'link', url: 'https://x.com/a' },
      { type: 'text', value: '), ¿no?' },
    ]);
    expect(splitLinks('https://en.wikipedia.org/wiki/Foo_(bar).')).toEqual([
      { type: 'link', url: 'https://en.wikipedia.org/wiki/Foo_(bar)' },
      { type: 'text', value: '.' },
    ]);
  });

  it('<url> es un link sin los <>', () => {
    expect(splitLinks('sin tarjeta <https://github.com> ok')).toEqual([
      { type: 'text', value: 'sin tarjeta ' },
      { type: 'link', url: 'https://github.com' },
      { type: 'text', value: ' ok' },
    ]);
  });

  it('no linkifica otros esquemas', () => {
    expect(splitLinks('javascript:alert(1) ftp://a.com')).toEqual([
      { type: 'text', value: 'javascript:alert(1) ftp://a.com' },
    ]);
  });
});
