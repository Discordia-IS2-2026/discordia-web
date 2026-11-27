import { describe, expect, it } from 'vitest';

import { canManageMessages, deletedMessageText } from './messageModeration';

describe('canManageMessages', () => {
  it('con MANAGE_MESSAGES o ADMINISTRATOR en los permisos del canal', () => {
    expect(canManageMessages(['VIEW_CHANNEL', 'MANAGE_MESSAGES'])).toBe(true);
    expect(canManageMessages(['ADMINISTRATOR'])).toBe(true);
  });

  it('sin ellos, o sin saber los permisos, no', () => {
    expect(canManageMessages(['VIEW_CHANNEL', 'PIN_MESSAGES', 'MANAGE_ROLES'])).toBe(false);
    expect(canManageMessages([])).toBe(false);
    expect(canManageMessages(undefined)).toBe(false);
    expect(canManageMessages(null)).toBe(false);
  });
});

it('deletedMessageText distingue si lo eliminó un moderador', () => {
  expect(deletedMessageText({ byModerator: true })).toBe('Mensaje eliminado por un moderador.');
  expect(deletedMessageText({ byModerator: false })).toBe('Mensaje eliminado.');
  expect(deletedMessageText({})).toBe('Mensaje eliminado.');
});
