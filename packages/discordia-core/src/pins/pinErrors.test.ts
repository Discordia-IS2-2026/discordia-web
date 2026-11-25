import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/client';
import { pinErrorMessage } from './pinErrors';

const apiError = (status: number, code: string) =>
  new ApiError('error', status, { error: { code, message: 'x' } } as never);

describe('pinErrorMessage', () => {
  it('traduce los códigos de messaging', () => {
    expect(pinErrorMessage(apiError(409, 'pin_limit_reached'), 'x')).toContain(
      '50 mensajes fijados',
    );
    expect(pinErrorMessage(apiError(403, 'missing_permission'), 'x')).toBe(
      'No tenés permiso para fijar mensajes en este canal.',
    );
    expect(pinErrorMessage(apiError(404, 'not_found'), 'x')).toBe(
      'El mensaje ya no está disponible.',
    );
  });

  it('un error que no es de la API usa su mensaje o el fallback', () => {
    expect(pinErrorMessage(new Error('sin red'), 'x')).toBe('sin red');
    expect(pinErrorMessage('raro', 'No se pudo fijar.')).toBe('No se pudo fijar.');
  });
});
