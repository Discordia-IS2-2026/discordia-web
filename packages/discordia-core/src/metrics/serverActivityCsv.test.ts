import { describe, expect, it } from 'vitest';
import type { ServerActivityMetrics } from '../types/serverActivity';
import { serverActivityCsv, serverActivityCsvFilename } from './serverActivityCsv';

const metrics: ServerActivityMetrics = {
  serverId: '11111111-1111-4111-8111-111111111111',
  period: '7d',
  from: '2026-10-23T12:00:00.000Z',
  to: '2026-10-30T12:00:00.000Z',
  activeMembers: 3,
  messagesSent: 12,
  newMembers: 1,
  hasActivity: true,
};

describe('serverActivityCsv', () => {
  it('exports the selected window and all three activity counts', () => {
    expect(serverActivityCsv(metrics)).toBe(
      'servidor,periodo,desde_utc,hasta_utc,miembros_activos,mensajes_enviados,nuevos_miembros,hubo_actividad\r\n' +
      '"11111111-1111-4111-8111-111111111111","7d","2026-10-23T12:00:00.000Z","2026-10-30T12:00:00.000Z","3","12","1","true"\r\n',
    );
    expect(serverActivityCsvFilename(metrics)).toBe(
      'discordia-actividad-11111111-1111-4111-8111-111111111111-7d-2026-10-30.csv',
    );
  });

  it('includes zeros when the period has no activity', () => {
    expect(serverActivityCsv({
      ...metrics, activeMembers: 0, messagesSent: 0, newMembers: 0, hasActivity: false,
    })).toContain('"0","0","0","false"');
  });

  it('quotes fields so a malformed identifier cannot create extra CSV cells', () => {
    expect(serverActivityCsv({ ...metrics, serverId: 'server,"other"' })).toContain(
      '"server,""other"""',
    );
    expect(serverActivityCsvFilename({ ...metrics, serverId: 'server/../bad' }))
      .not.toContain('../');
  });
});
