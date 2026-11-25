import { describe, expect, it } from 'vitest';

import { highlightCode } from './highlight';
import { hasMarkdown, markdownInlineText, parseMarkdown, parseMarkdownInline } from './markdown';

const USER = '11111111-1111-4111-8111-111111111111';
const EMOJI = '22222222-2222-4222-8222-222222222222';

describe('parseMarkdownInline', () => {
  it('deja el texto sin formato tal cual', () => {
    expect(parseMarkdownInline('hola mundo')).toEqual([{ type: 'text', value: 'hola mundo' }]);
  });

  it('negrita, cursiva, subrayado, tachado y spoiler', () => {
    expect(parseMarkdownInline('**a** *b* _c_ __d__ ~~e~~ ||f||')).toEqual([
      { type: 'bold', children: [{ type: 'text', value: 'a' }] },
      { type: 'text', value: ' ' },
      { type: 'italic', children: [{ type: 'text', value: 'b' }] },
      { type: 'text', value: ' ' },
      { type: 'italic', children: [{ type: 'text', value: 'c' }] },
      { type: 'text', value: ' ' },
      { type: 'underline', children: [{ type: 'text', value: 'd' }] },
      { type: 'text', value: ' ' },
      { type: 'strike', children: [{ type: 'text', value: 'e' }] },
      { type: 'text', value: ' ' },
      { type: 'spoiler', children: [{ type: 'text', value: 'f' }] },
    ]);
  });

  it('anida formatos', () => {
    expect(parseMarkdownInline('***ambos***')).toEqual([
      {
        type: 'bold',
        children: [{ type: 'italic', children: [{ type: 'text', value: 'ambos' }] }],
      },
    ]);
    expect(parseMarkdownInline('*a **b** c*')).toEqual([
      {
        type: 'italic',
        children: [
          { type: 'text', value: 'a ' },
          { type: 'bold', children: [{ type: 'text', value: 'b' }] },
          { type: 'text', value: ' c' },
        ],
      },
    ]);
    expect(parseMarkdownInline('||**secreto**||')).toEqual([
      {
        type: 'spoiler',
        children: [{ type: 'bold', children: [{ type: 'text', value: 'secreto' }] }],
      },
    ]);
  });

  it('código en línea sin formato adentro', () => {
    expect(parseMarkdownInline('usá `**x**` o ``a`b``')).toEqual([
      { type: 'text', value: 'usá ' },
      { type: 'code', value: '**x**' },
      { type: 'text', value: ' o ' },
      { type: 'code', value: 'a`b' },
    ]);
  });

  it('marcas sin cerrar, escapadas o sueltas quedan como texto', () => {
    expect(markdownInlineText(parseMarkdownInline('**hola'))).toBe('**hola');
    expect(parseMarkdownInline('\\*no\\*')).toEqual([{ type: 'text', value: '*no*' }]);
    expect(parseMarkdownInline('2 * 3 * 4')).toEqual([{ type: 'text', value: '2 * 3 * 4' }]);
    expect(parseMarkdownInline('snake_case_name')).toEqual([
      { type: 'text', value: 'snake_case_name' },
    ]);
    expect(parseMarkdownInline('`sin cerrar')).toEqual([{ type: 'text', value: '`sin cerrar' }]);
  });

  it('no parte URLs, menciones ni emojis', () => {
    expect(parseMarkdownInline('https://x.com/a_b_c y _d_')).toEqual([
      { type: 'text', value: 'https://x.com/a_b_c y ' },
      { type: 'italic', children: [{ type: 'text', value: 'd' }] },
    ]);
    expect(parseMarkdownInline('**https://x.com/a**')).toEqual([
      { type: 'bold', children: [{ type: 'text', value: 'https://x.com/a' }] },
    ]);
    expect(parseMarkdownInline(`_<:party_parrot:${EMOJI}>_ **<@${USER}>**`)).toEqual([
      { type: 'italic', children: [{ type: 'text', value: `<:party_parrot:${EMOJI}>` }] },
      { type: 'text', value: ' ' },
      { type: 'bold', children: [{ type: 'text', value: `<@${USER}>` }] },
    ]);
  });
});

describe('parseMarkdown', () => {
  it('un mensaje sin formato es un párrafo con sus saltos de línea', () => {
    const blocks = parseMarkdown('hola\nchau');
    expect(blocks).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'hola\nchau' }] },
    ]);
    expect(hasMarkdown(blocks)).toBe(false);
    expect(hasMarkdown(parseMarkdown('**hola**'))).toBe(true);
  });

  it('bloques de código con y sin lenguaje', () => {
    expect(parseMarkdown('mirá:\n```python\nprint("**hola**")\n```\nlisto')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'mirá:' }] },
      { type: 'codeBlock', language: 'python', code: 'print("**hola**")' },
      { type: 'paragraph', children: [{ type: 'text', value: 'listo' }] },
    ]);
    expect(parseMarkdown('```una línea```')).toEqual([
      { type: 'codeBlock', language: null, code: 'una línea' },
    ]);
    expect(parseMarkdown('```\na\n  b\n```')).toEqual([
      { type: 'codeBlock', language: null, code: 'a\n  b' },
    ]);
  });

  it('un bloque sin cerrar es texto', () => {
    expect(parseMarkdown('```py\nx')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: '```py\nx' }] },
    ]);
  });

  it('citas de una línea y >>> para el resto', () => {
    expect(parseMarkdown('> cita **fuerte**\n> sigue\nfuera')).toEqual([
      {
        type: 'quote',
        children: [
          { type: 'text', value: 'cita ' },
          { type: 'bold', children: [{ type: 'text', value: 'fuerte' }] },
          { type: 'text', value: '\nsigue' },
        ],
      },
      { type: 'paragraph', children: [{ type: 'text', value: 'fuera' }] },
    ]);
    expect(parseMarkdown('antes\n>>> todo\nesto')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'antes' }] },
      { type: 'quote', children: [{ type: 'text', value: 'todo\nesto' }] },
    ]);
    expect(parseMarkdown('>sin espacio')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: '>sin espacio' }] },
    ]);
  });
});

describe('highlightCode', () => {
  const kinds = (code: string, language: string) =>
    highlightCode(code, language)
      .filter((token) => token.type !== 'plain')
      .map((token) => [token.type, token.value]);

  it('conserva el código completo', () => {
    const code = 'def f(x):\n    return "hola" # comentario\n';
    expect(
      highlightCode(code, 'py')
        .map((token) => token.value)
        .join(''),
    ).toBe(code);
  });

  it('colorea palabras clave, strings, números, comentarios y funciones', () => {
    expect(kinds('def f(x): return None # ok', 'python')).toEqual([
      ['keyword', 'def'],
      ['function', 'f'],
      ['keyword', 'return'],
      ['literal', 'None'],
      ['comment', '# ok'],
    ]);
    expect(kinds('const n = 42; // x', 'ts')).toEqual([
      ['keyword', 'const'],
      ['number', '42'],
      ['comment', '// x'],
    ]);
    expect(kinds("SELECT * FROM t WHERE a = 'b'", 'sql')).toEqual([
      ['keyword', 'SELECT'],
      ['keyword', 'FROM'],
      ['keyword', 'WHERE'],
      ['string', "'b'"],
    ]);
  });

  it('sin lenguaje o con uno desconocido, texto plano', () => {
    expect(highlightCode('if x', null)).toEqual([{ type: 'plain', value: 'if x' }]);
    expect(highlightCode('if x', 'brainfuck')).toEqual([{ type: 'plain', value: 'if x' }]);
  });
});
