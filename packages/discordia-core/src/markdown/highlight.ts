/**
 * Resaltado de sintaxis de los bloques ```` ```lenguaje ````, compartido por web
 * y mobile. Es un tokenizador chico (comentarios, strings, números, palabras
 * clave, funciones), sin dependencias, para que ande igual en React Native. Un
 * lenguaje que no conoce se muestra sin colores.
 */

export type CodeTokenType =
  'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'literal' | 'function';

export interface CodeToken {
  type: CodeTokenType;
  value: string;
}

interface Language {
  lineComments: string[];
  blockComments?: [string, string][];
  /** Delimitadores de string, los más largos primero (`"""` antes que `"`). */
  strings: string[];
  keywords: Set<string>;
  literals: Set<string>;
  caseInsensitive?: boolean;
}

const words = (value: string) => new Set(value.split(/\s+/).filter(Boolean));

const C_LIKE = {
  lineComments: ['//'],
  blockComments: [['/*', '*/']] as [string, string][],
  strings: ['"', "'"],
};

const JS_KEYWORDS =
  'async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield';

const LANGUAGES: Record<string, Language> = {
  python: {
    lineComments: ['#'],
    strings: ['"""', "'''", '"', "'"],
    keywords: words(
      'and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self print',
    ),
    literals: words('True False None'),
  },
  javascript: {
    ...C_LIKE,
    strings: ['`', '"', "'"],
    keywords: words(JS_KEYWORDS),
    literals: words('true false null undefined NaN Infinity'),
  },
  typescript: {
    ...C_LIKE,
    strings: ['`', '"', "'"],
    keywords: words(
      `${JS_KEYWORDS} abstract as declare enum implements interface keyof namespace private protected public readonly satisfies type any boolean never number string unknown`,
    ),
    literals: words('true false null undefined NaN Infinity'),
  },
  java: {
    ...C_LIKE,
    keywords: words(
      'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws try var void volatile while record',
    ),
    literals: words('true false null'),
  },
  c: {
    ...C_LIKE,
    keywords: words(
      'auto break case char const continue default do double else enum extern float for goto if include define int long register return short signed sizeof static struct switch typedef union unsigned void volatile while',
    ),
    literals: words('NULL true false'),
  },
  cpp: {
    ...C_LIKE,
    keywords: words(
      'auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern float for friend if include define inline int long namespace new operator private protected public return short signed sizeof static struct switch template this throw try typedef typename union unsigned using virtual void volatile while std',
    ),
    literals: words('true false nullptr NULL'),
  },
  csharp: {
    ...C_LIKE,
    keywords: words(
      'abstract as async await base bool break byte case catch char class const continue decimal default delegate do double else enum event explicit extern float for foreach get if implicit in int interface internal is lock long namespace new object out override params private protected public readonly ref return sealed set short static string struct switch this throw try typeof uint ulong using var virtual void while',
    ),
    literals: words('true false null'),
  },
  go: {
    ...C_LIKE,
    strings: ['`', '"', "'"],
    keywords: words(
      'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var string int bool error byte rune float64',
    ),
    literals: words('true false nil iota'),
  },
  rust: {
    ...C_LIKE,
    strings: ['"'],
    keywords: words(
      'as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while i32 i64 u8 u32 u64 usize f64 bool str String Vec Option Result',
    ),
    literals: words('true false None Some Ok Err'),
  },
  kotlin: {
    ...C_LIKE,
    strings: ['"""', '"', "'"],
    keywords: words(
      'as break class continue data do else enum for fun if import in interface is object override package private protected public return sealed super this throw try typealias val var when while suspend',
    ),
    literals: words('true false null'),
  },
  sql: {
    lineComments: ['--'],
    blockComments: [['/*', '*/']],
    strings: ["'", '"'],
    keywords: words(
      'select from where and or not insert into values update set delete create table drop alter add primary key foreign references join left right inner outer full on group by order having limit offset as distinct union all in is like between exists case when then else end index view returning with asc desc count sum avg min max',
    ),
    literals: words('null true false'),
    caseInsensitive: true,
  },
  bash: {
    lineComments: ['#'],
    strings: ['"', "'"],
    keywords: words(
      'if then else elif fi for while until do done case esac function in return export local echo cd sudo npm git exit source alias',
    ),
    literals: words('true false'),
  },
  json: {
    lineComments: [],
    strings: ['"'],
    keywords: new Set(),
    literals: words('true false null'),
  },
};

const ALIASES: Record<string, string> = {
  py: 'python',
  python3: 'python',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  h: 'c',
  'c++': 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  'c#': 'csharp',
  golang: 'go',
  rs: 'rust',
  kt: 'kotlin',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  postgres: 'sql',
  postgresql: 'sql',
  mysql: 'sql',
};

const resolveLanguage = (name: string | null): Language | null => {
  if (!name) return null;
  const key = name.toLowerCase();
  return LANGUAGES[ALIASES[key] ?? key] ?? null;
};

/** ¿Hay resaltado para este lenguaje? */
export const isHighlightedLanguage = (name: string | null): boolean =>
  resolveLanguage(name) !== null;

const NUMBER = /(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)[a-zA-Z]*/y;
const IDENTIFIER = /[A-Za-z_$][\w$]*/y;

const matchAt = (pattern: RegExp, code: string, index: number): string | null => {
  pattern.lastIndex = index;
  return pattern.exec(code)?.[0] ?? null;
};

/** Fin (exclusivo) de un string que empieza en `index` con `quote`. */
const stringEnd = (code: string, index: number, quote: string): number => {
  const multiline = quote.length === 3 || quote === '`';
  let cursor = index + quote.length;
  while (cursor < code.length) {
    if (code[cursor] === '\\') {
      cursor += 2;
      continue;
    }
    if (code.startsWith(quote, cursor)) return cursor + quote.length;
    if (code[cursor] === '\n' && !multiline) return cursor;
    cursor += 1;
  }
  return code.length;
};

/**
 * Tokens de `code` para colorear. Sin lenguaje (o uno desconocido), un único
 * token `plain`. Concatenar los `value` devuelve el código original.
 */
export const highlightCode = (code: string, languageName: string | null): CodeToken[] => {
  const language = resolveLanguage(languageName);
  if (!language || code.length === 0) return [{ type: 'plain', value: code }];

  const tokens: CodeToken[] = [];
  const push = (type: CodeTokenType, value: string) => {
    const previous = tokens[tokens.length - 1];
    if (previous && previous.type === type) previous.value += value;
    else tokens.push({ type, value });
  };

  let index = 0;
  scan: while (index < code.length) {
    for (const marker of language.lineComments) {
      if (code.startsWith(marker, index)) {
        const end = code.indexOf('\n', index);
        const stop = end < 0 ? code.length : end;
        push('comment', code.slice(index, stop));
        index = stop;
        continue scan;
      }
    }
    for (const [open, close] of language.blockComments ?? []) {
      if (code.startsWith(open, index)) {
        const end = code.indexOf(close, index + open.length);
        const stop = end < 0 ? code.length : end + close.length;
        push('comment', code.slice(index, stop));
        index = stop;
        continue scan;
      }
    }
    for (const quote of language.strings) {
      if (code.startsWith(quote, index)) {
        const stop = stringEnd(code, index, quote);
        push('string', code.slice(index, stop));
        index = stop;
        continue scan;
      }
    }

    const previous = code[index - 1];
    const afterWord = previous !== undefined && /[\w$]/.test(previous);
    const number = afterWord ? null : matchAt(NUMBER, code, index);
    if (number) {
      push('number', number);
      index += number.length;
      continue;
    }
    const word = afterWord ? null : matchAt(IDENTIFIER, code, index);
    if (word) {
      const key = language.caseInsensitive ? word.toLowerCase() : word;
      const type: CodeTokenType = language.literals.has(key)
        ? 'literal'
        : language.keywords.has(key)
          ? 'keyword'
          : /^\s*\(/.test(code.slice(index + word.length, index + word.length + 8))
            ? 'function'
            : 'plain';
      push(type, word);
      index += word.length;
      continue;
    }

    push('plain', code[index]!);
    index += 1;
  }
  return tokens;
};
