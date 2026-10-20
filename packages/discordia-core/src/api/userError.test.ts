import { describe, expect, it } from 'vitest';

import { ApiError } from './client';
import { getUserErrorMessage, isServerSuspendedError } from './userError';

describe('server suspended errors', () => {
  const suspended = new ApiError('Forbidden', 403, { detail: 'server is suspended' });
  const forbidden = new ApiError('Forbidden', 403, {
    detail: 'only server members can view channels',
  });

  it('recognizes only the 403 that discordia-servers returns for a suspended server', () => {
    expect(isServerSuspendedError(suspended)).toBe(true);
    expect(isServerSuspendedError(forbidden)).toBe(false);
    expect(isServerSuspendedError(new ApiError('x', 404, { detail: 'server is suspended' }))).toBe(
      false,
    );
    expect(isServerSuspendedError(new ApiError('x', 403, null))).toBe(false);
    expect(isServerSuspendedError(new Error('server is suspended'))).toBe(false);
  });

  it('explains the suspension instead of a generic permission error', () => {
    expect(getUserErrorMessage(suspended, 'fallback')).toBe(
      'Este servidor está suspendido por el staff de Discordia.',
    );
    expect(getUserErrorMessage(forbidden, 'fallback')).toBe('No tienes permiso para hacer esto.');
  });
});
