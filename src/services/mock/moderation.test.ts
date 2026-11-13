import { describe, expect, it } from 'vitest';

import { ApiError } from '@discordia/core';
import type { ServerMember } from '@discordia/core';

import { createMockModerationService } from './moderation';

const member = (userId: string): ServerMember => ({
  membershipId: `m-${userId}`,
  userId,
  joinedAt: '2026-10-01T00:00:00.000Z',
});

describe('servicio de moderación mock', () => {
  it('banear quita al miembro y no duplica el veto', async () => {
    const service = createMockModerationService({ members: [member('luna'), member('nico')] });

    const first = await service.ban('s1', 'luna', 'spam');
    const second = await service.ban('s1', 'luna');
    expect(second.id).toBe(first.id);
    expect((await service.listBans('s1')).data).toHaveLength(1);
    expect((await service.listMembers('s1')).data.map((item) => item.userId)).toEqual(['nico']);
  });

  it('desbanear un veto inexistente responde 404 como el backend', async () => {
    const service = createMockModerationService();
    await expect(service.unban('s1', 'ghost')).rejects.toMatchObject({ status: 404 });
  });

  it('expulsar elimina solo la membresía indicada, sin banear ni afectar un reingreso', async () => {
    const service = createMockModerationService({ members: [member('luna')] });
    expect(await service.kick('s1', 'm-luna')).toBeUndefined();
    expect((await service.listMembers('s1')).data).toEqual([]);
    expect((await service.listBans('s1')).data).toEqual([]);
    service.state.members.push({ ...member('luna'), membershipId: 'rejoined' });
    await expect(service.kick('s1', 'm-luna')).rejects.toMatchObject({ status: 404 });
    expect((await service.listMembers('s1')).data).toHaveLength(1);
  });

  it('solo admite una transferencia pendiente por servidor y se puede cancelar', async () => {
    const service = createMockModerationService();
    const transfer = await service.requestOwnershipTransfer('s1', 'luna');
    await expect(service.requestOwnershipTransfer('s1', 'nico')).rejects.toMatchObject({
      status: 409,
    });

    const cancelled = await service.cancelOwnershipTransfer('s1', transfer.id);
    expect(cancelled.status).toBe('CANCELLED');
    await expect(service.cancelOwnershipTransfer('s1', transfer.id)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('failNext hace fallar una sola vez la operación indicada', async () => {
    const service = createMockModerationService(
      {},
      { failNext: { ban: new ApiError('forbidden', 403, null) } },
    );
    await expect(service.ban('s1', 'luna')).rejects.toBeInstanceOf(ApiError);
    await expect(service.ban('s1', 'luna')).resolves.toMatchObject({ userId: 'luna' });
  });
});
