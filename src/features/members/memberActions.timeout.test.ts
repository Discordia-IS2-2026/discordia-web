import { describe, expect, it, vi } from 'vitest';
import type { ServerMember, ServerRole } from '@discordia/core';

import { memberActions } from './memberActions';

const NOW = Date.parse('2026-11-14T12:00:00.000Z');
const server = { id: 's1', name: 'Discordia', iconUrl: null, ownerId: 'owner' };
const role = (position: number, permissions: string[] = ['SEND_MESSAGES']): ServerRole => ({
  id: `role-${position}`,
  serverId: 's1',
  name: `Rol ${position}`,
  position,
  permissions,
  createdAt: '',
  updatedAt: '',
});
const member = (userId: string, timedOutUntil: string | null = null): ServerMember => ({
  membershipId: `m-${userId}`,
  userId,
  joinedAt: '',
  timedOutUntil,
});
const handlers = { onTimeoutMember: vi.fn(), onLiftMemberTimeout: vi.fn(), onKickMember: vi.fn() };
const future = new Date(NOW + 60_000).toISOString();
const past = new Date(NOW - 1).toISOString();

describe('aislar temporalmente en el menú del miembro', () => {
  it('el owner puede aislar a cualquiera salvo a sí mismo y a un ADMINISTRATOR', () => {
    const actions = (target: ServerMember, targetRole?: ServerRole) =>
      memberActions(target, server, 'owner', handlers, { targetRole, now: NOW });
    expect(actions(member('ana')).canTimeout).toBe(true);
    expect(actions(member('ana'), role(9)).canTimeout).toBe(true);
    expect(actions(member('owner')).canTimeout).toBe(false);
    expect(actions(member('ana'), role(0, ['ADMINISTRATOR'])).canTimeout).toBe(false);
  });

  it('un administrador solo aísla a roles estrictamente menores; nunca al owner', () => {
    const admin = role(3, ['ADMINISTRATOR']);
    const actions = (target: ServerMember, targetRole?: ServerRole) =>
      memberActions(target, server, 'admin', handlers, { actorRole: admin, targetRole, now: NOW });
    expect(actions(member('ana')).canTimeout).toBe(true); // sin rol
    expect(actions(member('ana'), role(2)).canTimeout).toBe(true);
    expect(actions(member('ana'), role(3)).canTimeout).toBe(false);
    expect(actions(member('ana'), role(4)).canTimeout).toBe(false);
    expect(actions(member('owner')).canTimeout).toBe(false);
    expect(actions(member('admin'), admin).canTimeout).toBe(false);
    // Kick sigue como antes: la jerarquía la valida el backend.
    expect(actions(member('ana'), role(4)).canKick).toBe(true);
  });

  it('sin el handler (no modera) no aparece ninguna opción de aislamiento', () => {
    const actions = memberActions(member('ana', future), server, 'ana2', {}, { now: NOW });
    expect(actions.canTimeout).toBe(false);
    expect(actions.canLiftTimeout).toBe(false);
  });

  it('"Quitar aislamiento" solo con un aislamiento vigente', () => {
    const lift = (target: ServerMember) =>
      memberActions(target, server, 'owner', handlers, { now: NOW }).canLiftTimeout;
    expect(lift(member('ana', future))).toBe(true);
    expect(lift(member('ana', past))).toBe(false);
    expect(lift(member('ana', null))).toBe(false);
    expect(
      memberActions(member('ana', future), server, 'owner', handlers, { now: NOW }).isTimedOut,
    ).toBe(true);
  });
});
