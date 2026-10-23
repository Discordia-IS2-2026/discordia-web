import { expect, it } from 'vitest';
import { isRoleOrderAllowed, moveRoleInAllowedSlots } from '@discordia/core';
import { hierarchyContext } from './roleFixtures';

it('moves among sparse authorized slots without shifting protected positions', () => {
  const context = hierarchyContext(false);
  const ids = context.roles.map((role) => role.id);
  const moved = moveRoleInAllowedSlots(context, ids, 'Bajo', 'Alto')!;
  expect(moved).toEqual(['Superior', 'Bajo', 'Protegido', 'Alto', 'Medio']);
  expect(isRoleOrderAllowed(context, moved)).toBe(true);
  expect(moveRoleInAllowedSlots(context, moved, 'Alto', 'Medio')).toEqual([
    'Superior',
    'Bajo',
    'Protegido',
    'Medio',
    'Alto',
  ]);
  for (const target of ['Protegido', 'Superior', 'foreign'])
    expect(moveRoleInAllowedSlots(context, ids, 'Bajo', target)).toBeNull();
  expect(moveRoleInAllowedSlots(context, ids, 'Superior', 'Bajo')).toBeNull();
  expect(moveRoleInAllowedSlots(context, ids, 'Bajo', 'Bajo')).toBeNull();
});

it('validates the complete set and never assumes owner authority beyond provided capabilities', () => {
  const context = hierarchyContext();
  const ids = context.roles.map((role) => role.id);
  expect(moveRoleInAllowedSlots(context, ids, 'Bajo', 'Superior')).toEqual([
    'Bajo',
    'Superior',
    'Alto',
    'Protegido',
    'Medio',
  ]);
  expect(isRoleOrderAllowed(context, ids.slice(1))).toBe(false);
  expect(isRoleOrderAllowed(context, ['foreign', ...ids.slice(1)])).toBe(false);
  expect(isRoleOrderAllowed(context, [ids[1]!, ...ids.slice(1)])).toBe(false);
  context.actor.reorderablePositions = [];
  expect(moveRoleInAllowedSlots(context, ids, 'Bajo', 'Superior')).toBeNull();
});
