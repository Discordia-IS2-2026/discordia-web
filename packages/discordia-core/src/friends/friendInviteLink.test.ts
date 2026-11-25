import { describe, expect, it } from 'vitest';

import { friendInviteCodeFrom, friendInviteUrl } from './friendInviteLink';

const CODE = 'Ab3_dE-fGh1jK2lM3nO4pQ';

describe('friendInviteUrl', () => {
  it('arma la URL de la web sin barras duplicadas', () => {
    expect(friendInviteUrl('https://discordia.example/', CODE)).toBe(
      `https://discordia.example/friend-invite/${CODE}`,
    );
  });
});

describe('friendInviteCodeFrom', () => {
  it.each([
    [CODE],
    [`  ${CODE}  `],
    [`https://discordia.example/friend-invite/${CODE}`],
    [`http://localhost:5173/friend-invite/${CODE}/?x=1#y`],
  ])('saca el código de %s', (input) => {
    expect(friendInviteCodeFrom(input)).toBe(CODE);
  });

  it.each([[''], ['hola mundo'], ['abc'], ['https://otro.com/invite/abc'], ['%E0%A4%A']])(
    'rechaza %s',
    (input) => {
      expect(friendInviteCodeFrom(input)).toBeNull();
    },
  );
});
