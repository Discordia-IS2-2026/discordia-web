import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  RecoveryCodesResponse,
  TwoFactorConfirmInput,
  TwoFactorPasswordInput,
  TwoFactorSetupResponse,
} from '../types/auth';

/** Gestión del 2FA con la sesión iniciada (perfil > seguridad). */
export const twoFactorApi = {
  /** Empieza la activación: devuelve el QR (otpauth_uri) y el secreto. Queda pendiente. */
  setup: (input: TwoFactorPasswordInput) =>
    apiClient.post<TwoFactorSetupResponse>('/auth/2fa/setup', input, {
      headers: getAuthHeaders(),
    }),
  /** Confirma con un código de la app y activa el 2FA. Devuelve los códigos de recuperación. */
  confirm: (input: TwoFactorConfirmInput) =>
    apiClient.post<RecoveryCodesResponse>('/auth/2fa/confirm', input, {
      headers: getAuthHeaders(),
    }),
  /** Genera códigos de recuperación nuevos; los anteriores dejan de servir. */
  regenerateRecoveryCodes: (input: TwoFactorPasswordInput) =>
    apiClient.post<RecoveryCodesResponse>('/auth/2fa/recovery-codes', input, {
      headers: getAuthHeaders(),
    }),
  disable: (input: TwoFactorPasswordInput) =>
    apiClient.post<void>('/auth/2fa/disable', input, { headers: getAuthHeaders() }),
};
