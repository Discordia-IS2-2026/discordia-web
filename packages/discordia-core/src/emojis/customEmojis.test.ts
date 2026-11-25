import { describe, expect, it } from 'vitest';

import {
  customEmojisAsText,
  emojiCapacityProblem,
  emojiFileProblem,
  emojiNameProblem,
  extractCustomEmojiIds,
  formatCustomEmojiToken,
  parseCustomEmojiToken,
  splitCustomEmojiText,
  suggestEmojiName,
} from './customEmojis';
import { replyExcerpt } from '../replies/replyExcerpt';

const ID = '0b0f7c4e-8e57-4b3c-9d8e-2a3c1d9f0a11';

describe('tokens de emojis personalizados', () => {
  it('arma y lee <:nombre:id> y <a:nombre:id>', () => {
    expect(formatCustomEmojiToken({ id: ID, name: 'gg', animated: false })).toBe(`<:gg:${ID}>`);
    expect(parseCustomEmojiToken(`<a:dance:${ID}>`)).toEqual({
      id: ID,
      name: 'dance',
      animated: true,
    });
    expect(parseCustomEmojiToken('👍')).toBeNull();
  });

  it('parte el texto y extrae los ids', () => {
    expect(splitCustomEmojiText(`hola <:gg:${ID}>!`)).toEqual([
      { type: 'text', value: 'hola ' },
      { type: 'emoji', id: ID, name: 'gg', animated: false },
      { type: 'text', value: '!' },
    ]);
    expect(extractCustomEmojiIds(`<:gg:${ID}> <a:gg:${ID}>`)).toEqual([ID]);
    expect(customEmojisAsText(`gg <:gg:${ID}>`)).toBe('gg :gg:');
    expect(replyExcerpt(`gg <:gg:${ID}>`, {})).toBe('gg :gg:');
  });
});

describe('validaciones de la carga (CA2)', () => {
  it('formato y tamaño', () => {
    expect(emojiFileProblem({ contentType: 'image/png', sizeBytes: 1024 })).toBeNull();
    expect(emojiFileProblem({ contentType: 'image/gif', sizeBytes: 5 * 1024 * 1024 })).toBeNull();
    expect(emojiFileProblem({ contentType: 'image/jpeg', sizeBytes: 10 })).toMatch(
      /PNG, WebP o GIF/,
    );
    expect(emojiFileProblem({ contentType: 'image/webp', sizeBytes: 5 * 1024 * 1024 + 1 })).toMatch(
      /5 MB/,
    );
  });

  it('nombre válido y no repetido', () => {
    expect(emojiNameProblem('party_blob')).toBeNull();
    expect(emojiNameProblem('x')).toMatch(/al menos 2/);
    expect(emojiNameProblem('con espacio')).toMatch(/solo letras/);
    expect(emojiNameProblem('Party_Blob', [{ name: 'party_blob' }])).toMatch(/Ya hay/);
  });

  it('capacidad y nombre sugerido', () => {
    expect(emojiCapacityProblem(49, 50)).toBeNull();
    expect(emojiCapacityProblem(50, 50)).toMatch(/máximo/);
    expect(suggestEmojiName('Party Blob!.png')).toBe('Party_Blob');
    expect(suggestEmojiName('ñandú.gif')).toBe('nandu');
    expect(suggestEmojiName('?.png')).toBe('emoji');
  });
});
