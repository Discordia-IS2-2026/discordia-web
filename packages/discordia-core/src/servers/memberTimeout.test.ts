import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/client';
import {
  MEMBER_TIMEOUT_DURATIONS,
  formatTimeoutUntil,
  getLiftMemberTimeoutErrorMessage,
  getMemberTimeoutErrorMessage,
  isTimeoutActive,
  memberTimedOutMessage,
  memberTimedOutUntil,
  memberTimeoutActions,
  memberTimeoutDialogCopy,
  memberTimeoutMenuLabel,
  memberTimeoutLabel,
  myTimeoutBlockedAttemptNotice,
  myTimeoutComposerNotice,
  myTimeoutNotice,
  timeoutUntilPhrase,
} from './memberTimeout';

// Fechas en hora local: el formateo muestra la hora del usuario.
const now = new Date(2026, 10, 14, 12, 0, 0);
const todayAt = new Date(2026, 10, 14, 18, 5, 0).toISOString();
const tomorrowAt = new Date(2026, 10, 15, 9, 30, 0).toISOString();

const problem = (status: number, body: Record<string, unknown>) =>
  new ApiError(String(body.detail ?? 'error'), status, body);

describe('duraciones', () => {
  it('ofrece exactamente las duraciones que acepta servers, en orden', () => {
    expect(MEMBER_TIMEOUT_DURATIONS.map((option) => option.seconds)).toEqual([
      60, 300, 600, 3600, 86400, 604800,
    ]);
    expect(MEMBER_TIMEOUT_DURATIONS.map((option) => option.label)).toEqual([
      '60 segundos',
      '5 minutos',
      '10 minutos',
      '1 hora',
      '1 día',
      '1 semana',
    ]);
  });
});

describe('formateo del "hasta"', () => {
  it('HH:MM si es hoy; día y hora si es otro día', () => {
    expect(formatTimeoutUntil(todayAt, now)).toBe('18:05');
    expect(formatTimeoutUntil(tomorrowAt, now)).toBe('15/11 09:30');
    expect(timeoutUntilPhrase(todayAt, now)).toBe('hasta las 18:05');
    expect(timeoutUntilPhrase(tomorrowAt, now)).toBe('hasta el 15/11 a las 09:30');
  });

  it('arma el cartel del aislado y el tooltip de la lista', () => {
    expect(myTimeoutNotice(todayAt, now)).toBe(
      'Estás aislado hasta las 18:05. No podés enviar mensajes ni hablar por voz.',
    );
    expect(memberTimeoutLabel(tomorrowAt, now)).toBe('Aislado hasta el 15/11 a las 09:30');
  });

  it('tolera fechas inválidas', () => {
    expect(formatTimeoutUntil('mañana', now)).toBe('');
    expect(timeoutUntilPhrase('mañana', now)).toBe('por un tiempo');
  });

  it('isTimeoutActive compara contra ahora (estrictamente futuro)', () => {
    expect(isTimeoutActive(null)).toBe(false);
    expect(isTimeoutActive(todayAt, now.getTime())).toBe(true);
    expect(isTimeoutActive(new Date(now).toISOString(), now.getTime())).toBe(false);
    expect(isTimeoutActive('mañana', now.getTime())).toBe(false);
  });
});

describe('403 member_timed_out de messaging', () => {
  const timedOut = new ApiError('member is timed out', 403, {
    error: { code: 'member_timed_out', message: 'member is timed out', until: todayAt },
  });

  it('extrae el until solo de ese error', () => {
    expect(memberTimedOutUntil(timedOut)).toBe(todayAt);
    expect(
      memberTimedOutUntil(new ApiError('x', 403, { error: { code: 'forbidden' } })),
    ).toBeNull();
    expect(
      memberTimedOutUntil(
        new ApiError('x', 400, { error: { code: 'member_timed_out', until: todayAt } }),
      ),
    ).toBeNull();
    expect(memberTimedOutUntil(new Error('boom'))).toBeNull();
  });

  it('lo traduce al cartel con la hora', () => {
    expect(memberTimedOutMessage(timedOut, now)).toBe(
      'Estás aislado hasta las 18:05. No podés enviar mensajes ni hablar por voz.',
    );
    expect(memberTimedOutMessage(new Error('boom'), now)).toBeNull();
  });
});

describe('errores de aislar y quitar aislamiento', () => {
  it.each([
    [
      problem(403, { detail: 'missing permission to time out members of this server' }),
      'No tenés permiso para aislar miembros de este servidor.',
    ],
    [
      problem(403, { detail: 'target has an equal or higher role' }),
      'No podés moderar a alguien con un rol igual o superior al tuyo.',
    ],
    [
      problem(403, { detail: 'server is suspended' }),
      'Este servidor está suspendido por el staff de Discordia.',
    ],
    [
      problem(409, { detail: 'x', code: 'OWNER_CANNOT_BE_TIMED_OUT' }),
      'No se puede aislar al propietario del servidor.',
    ],
    [
      problem(409, { detail: 'x', code: 'ADMINISTRATOR_CANNOT_BE_TIMED_OUT' }),
      'No se puede aislar a un administrador.',
    ],
    [
      problem(400, { detail: 'users cannot time out themselves' }),
      'No podés aislarte a vos mismo.',
    ],
    [
      problem(400, { detail: 'durationSeconds must be one of 60, 300' }),
      'Elegí una de las duraciones disponibles.',
    ],
    [
      problem(404, { detail: 'membership not found' }),
      'El miembro ya no pertenece al servidor. Actualizá la lista.',
    ],
    [new Error('red'), 'No se pudo aislar al miembro. Probá de nuevo.'],
  ])('aislar: %#', (error, message) => {
    expect(getMemberTimeoutErrorMessage(error)).toBe(message);
  });

  it('quitar aislamiento', () => {
    expect(getLiftMemberTimeoutErrorMessage(problem(409, { detail: 'x' }))).toBe(
      'No se puede modificar el aislamiento del propietario.',
    );
    expect(
      getLiftMemberTimeoutErrorMessage(
        problem(403, { detail: 'target has an equal or higher role' }),
      ),
    ).toBe('No podés moderar a alguien con un rol igual o superior al tuyo.');
    expect(getLiftMemberTimeoutErrorMessage(new Error('red'))).toBe(
      'No se pudo quitar el aislamiento. Probá de nuevo.',
    );
  });
});

describe('textos de aislar / cambiar aislamiento', () => {
  it('el menú se llama según haya un aislamiento vigente', () => {
    expect(memberTimeoutMenuLabel(false)).toBe('Aislar temporalmente');
    expect(memberTimeoutMenuLabel(true)).toBe('Cambiar aislamiento');
  });

  it('modal sin aislamiento vigente (o vencido): los textos de siempre', () => {
    const expected = {
      title: 'Aislar temporalmente a Luna',
      confirmLabel: 'Aislar',
      pendingLabel: 'Aislando...',
      currentNotice: null,
    };
    expect(memberTimeoutDialogCopy('Luna', null, now)).toEqual(expected);
    expect(
      memberTimeoutDialogCopy('Luna', new Date(2026, 10, 14, 11, 0).toISOString(), now),
    ).toEqual(expected);
  });

  it('modal ya aislado: cambiar, con la hora del actual', () => {
    expect(memberTimeoutDialogCopy('Luna', todayAt, now)).toEqual({
      title: 'Cambiar aislamiento de Luna',
      confirmLabel: 'Cambiar',
      pendingLabel: 'Cambiando...',
      currentNotice:
        'Ahora está aislado hasta las 18:05. La nueva duración reemplaza a la actual y empieza a contar desde ahora.',
    });
    expect(memberTimeoutDialogCopy('Luna', tomorrowAt, now).currentNotice).toMatch(
      /^Ahora está aislado hasta el 15\/11 a las 09:30\./,
    );
  });
});

describe('memberTimeoutActions (reglas compartidas web y mobile)', () => {
  const role = (position: number, permissions: string[] = ['SEND_MESSAGES']) => ({
    position,
    permissions,
  });
  const base = { ownerId: 'owner', canModerate: true, now: now.getTime() };
  const future = new Date(now.getTime() + 60_000).toISOString();

  it('el owner aísla a cualquiera salvo a sí mismo y a un ADMINISTRATOR', () => {
    const run = (targetUserId: string, targetRole?: ReturnType<typeof role>) =>
      memberTimeoutActions({ ...base, actorId: 'owner', targetUserId, targetRole });
    expect(run('ana').canTimeout).toBe(true);
    expect(run('ana', role(9)).canTimeout).toBe(true);
    expect(run('OWNER').canTimeout).toBe(false);
    expect(run('ana', role(0, ['ADMINISTRATOR'])).canTimeout).toBe(false);
  });

  it('un administrador solo sobre roles estrictamente menores; nunca al owner ni a sí mismo', () => {
    const actorRole = role(3, ['ADMINISTRATOR']);
    const run = (targetUserId: string, targetRole?: ReturnType<typeof role>) =>
      memberTimeoutActions({ ...base, actorId: 'admin', actorRole, targetUserId, targetRole });
    expect(run('ana').canTimeout).toBe(true);
    expect(run('ana', role(2)).canTimeout).toBe(true);
    expect(run('ana', role(3)).canTimeout).toBe(false);
    expect(run('ana', role(4)).canTimeout).toBe(false);
    expect(run('owner').canTimeout).toBe(false);
    expect(run('admin', actorRole).canTimeout).toBe(false);
  });

  it('sin moderar no ofrece nada; quitar y "Cambiar aislamiento" solo con uno vigente', () => {
    expect(
      memberTimeoutActions({
        ...base,
        canModerate: false,
        actorId: 'owner',
        targetUserId: 'ana',
        timedOutUntil: future,
      }),
    ).toEqual({
      canTimeout: false,
      canLiftTimeout: false,
      isTimedOut: true,
      menuLabel: 'Cambiar aislamiento',
    });
    expect(
      memberTimeoutActions({
        ...base,
        actorId: 'owner',
        targetUserId: 'ana',
        timedOutUntil: future,
      }),
    ).toEqual({
      canTimeout: true,
      canLiftTimeout: true,
      isTimedOut: true,
      menuLabel: 'Cambiar aislamiento',
    });
    expect(
      memberTimeoutActions({ ...base, actorId: 'owner', targetUserId: 'ana', timedOutUntil: null }),
    ).toEqual({
      canTimeout: true,
      canLiftTimeout: false,
      isTimedOut: false,
      menuLabel: 'Aislar temporalmente',
    });
  });
});

describe('textos de la barra de mensajes del aislado', () => {
  it('el placeholder y el aviso al intentar escribir llevan la hora', () => {
    expect(myTimeoutComposerNotice(todayAt, now)).toBe(
      'Estás aislado hasta las 18:05. No podés enviar mensajes.',
    );
    expect(myTimeoutBlockedAttemptNotice(todayAt, now)).toBe(
      'No podés enviar mensajes: estás aislado hasta las 18:05.',
    );
    expect(myTimeoutBlockedAttemptNotice(tomorrowAt, now)).toBe(
      'No podés enviar mensajes: estás aislado hasta el 15/11 a las 09:30.',
    );
  });
});
