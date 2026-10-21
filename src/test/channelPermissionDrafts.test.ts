import { expect, it } from 'vitest';
import {
  channelPermissionChanges,
  channelPermissionsValidation,
  changePermissionDecision,
  draftOverride,
  permissionDecision,
} from '@discordia/core';
import { channelPermissionsSnapshot } from './channelPermissionsFixtures';

it('maps the three decisions to complete disjoint arrays without losing unrelated permissions', () => {
  const before = { allow: ['VIEW_CHANNEL', 'SEND_MESSAGES'], deny: ['MENTION_ROLES'] };
  expect(permissionDecision(before, 'SEND_MESSAGES')).toBe('allow');
  const deny = changePermissionDecision(before, 'SEND_MESSAGES', 'deny');
  expect(deny).toEqual({ allow: ['VIEW_CHANNEL'], deny: ['MENTION_ROLES', 'SEND_MESSAGES'] });
  expect(permissionDecision(deny, 'SEND_MESSAGES')).toBe('deny');
  expect(changePermissionDecision(deny, 'SEND_MESSAGES', 'inherit')).toEqual({
    allow: ['VIEW_CHANNEL'],
    deny: ['MENTION_ROLES'],
  });
  expect(permissionDecision({ allow: [], deny: [] }, 'VIEW_CHANNEL')).toBe('inherit');
});

it('differentiates reset from empty replacement and omits unchanged roles', () => {
  const snapshot = channelPermissionsSnapshot();
  expect(
    channelPermissionChanges(snapshot, { 'role-0': { reset: true }, 'role-1': { reset: true } }),
  ).toEqual([{ roleId: 'role-0', reset: true }]);
  expect(draftOverride(snapshot.data[0], { reset: true })).toEqual({ allow: [], deny: [] });
  expect(channelPermissionChanges(snapshot, { 'role-0': { allow: [], deny: [] } })).toEqual([
    { roleId: 'role-0', allow: [], deny: [] },
  ]);
  expect(
    channelPermissionChanges(snapshot, {
      'role-0': { allow: ['VIEW_CHANNEL', 'VIEW_CHANNEL'], deny: [] },
    }),
  ).toEqual([]);
});

it('validates 50 roles, serialized UTF-8 bytes, unknown permissions and disappearing resources', () => {
  const snapshot = channelPermissionsSnapshot('channel', 'TEXT', 51);
  const drafts = Object.fromEntries(
    snapshot.data.map((r) => [r.roleId, { allow: ['SEND_MESSAGES'], deny: [] }]),
  );
  expect(channelPermissionsValidation(snapshot, drafts, null)).toMatch(/50 roles/);
  delete drafts['role-50'];
  expect(channelPermissionsValidation(snapshot, drafts, null)).toBeNull();
  // One change may exceed 16 KiB; this is a role limit, not a permission count limit.
  const big = 'á'.repeat(9000);
  const large = channelPermissionsSnapshot();
  large.data[1].roleId = big;
  expect(
    channelPermissionsValidation(large, { [big]: { allow: ['VIEW_CHANNEL'], deny: [] } }, null),
  ).toMatch(/16 KiB/);
  const unknown = channelPermissionsSnapshot();
  unknown.data[0].allow.push('FUTURE_PERMISSION');
  expect(channelPermissionsValidation(unknown, { 'role-0': { reset: true } }, null)).toMatch(
    /desconocidos/,
  );
  const remote = channelPermissionsSnapshot();
  remote.data = [];
  expect(channelPermissionsValidation(unknown, { 'role-0': { reset: true } }, remote)).toMatch(
    /ya no está disponible/,
  );
});
