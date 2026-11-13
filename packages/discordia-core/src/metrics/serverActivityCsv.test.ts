import { describe, expect, it } from 'vitest';
import type { ServerActivityMetrics } from '../types/serverActivity';
import { serverActivityCsv, serverActivityCsvFilename } from './serverActivityCsv';

const metrics: ServerActivityMetrics = {
  serverId: 'internal-server-id',
  period: '30d',
  from: '2026-09-30T12:00:00.000Z',
  to: '2026-10-30T12:00:00.000Z',
  activeMembers: 3,
  messagesSent: 12,
  newMembers: 1,
  hasActivity: true,
  daily: Array.from({ length: 31 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 8, 30 + index)).toISOString().slice(0, 10),
    activeMembers: 2,
    messagesSent: index,
    newMembers: index === 1 ? 1 : 0,
  })),
};

describe('serverActivityCsv', () => {
  it.each(['7d', '30d', '90d'] as const)('exports one row per selected day for %s', (period) => {
    const count = Number(period.slice(0, -1));
    const daily = Array.from({ length: count + 1 }, (_, index) => ({
      date: new Date(Date.UTC(2026, 8, 1 + index)).toISOString().slice(0, 10),
      activeMembers: 2,
      messagesSent: index,
      newMembers: 0,
    }));
    const selected = { ...metrics, period, daily };
    expect(serverActivityCsv(selected, 'Comunidad').trim().split('\r\n')).toHaveLength(count + 1);
    expect(serverActivityCsvFilename(selected, 'Comunidad')).toContain(`-${count}-dias-`);
  });
  it('exports 30 days with the server name and simple dates, without internal metadata', () => {
    const csv = serverActivityCsv(metrics, 'Comunidad');
    const rows = csv.trim().split('\r\n');
    expect(rows).toHaveLength(31);
    expect(rows[0]).toBe('Servidor,Fecha,Miembros activos,Mensajes enviados,Nuevos miembros');
    expect(rows[1]).toBe('"Comunidad","01/10/2026","2","1","1"');
    expect(rows[30]).toBe('"Comunidad","30/10/2026","2","30","0"');
    expect(csv).not.toContain(metrics.serverId);
    expect(csv).not.toContain('UTC');
    expect(csv).not.toContain('T12:00');
    expect(serverActivityCsvFilename(metrics, 'Mi comunidad')).toBe(
      'discordia-actividad-Mi-comunidad-30-dias-2026-10-30.csv',
    );
  });

  it('keeps days with zero activity', () => {
    const daily = metrics.daily!.map((point) => ({ ...point, messagesSent: 0, newMembers: 0 }));
    expect(serverActivityCsv({ ...metrics, daily }, 'Comunidad').match(/"0","0"/g)).toHaveLength(
      30,
    );
  });

  it('escapes names and prevents formulas and unsafe filenames', () => {
    expect(serverActivityCsv(metrics, 'Comunidad,"amigos"')).toContain('"Comunidad,""amigos"""');
    expect(serverActivityCsv(metrics, '=SUM(A1)')).toContain('"\'=SUM(A1)"');
    expect(serverActivityCsvFilename(metrics, '../../Comunidad')).not.toContain('../');
  });

  it('refuses to present an aggregate or incomplete data as a daily export', () => {
    expect(() =>
      serverActivityCsv(
        {
          ...metrics,
          daily: metrics.daily!.map((point) => ({ ...point, activeMembers: undefined })),
        },
        'Comunidad',
      ),
    ).toThrow(/miembros activos/);
    expect(() => serverActivityCsv({ ...metrics, daily: undefined }, 'Comunidad')).toThrow(
      /detalle diario/,
    );
    expect(() => serverActivityCsv({ ...metrics, daily: [] }, 'Comunidad')).toThrow(
      /detalle diario/,
    );
  });
});
