import { ApiError, apiClient } from './client';
import type {
  AuthSession,
  ForgotPasswordInput,
  GoogleLoginInput,
  GoogleLoginResult,
  GoogleUsernameInput,
  LoginInput,
  LoginResponse,
  MessageResponse,
  MfaChallenge,
  RegisterInput,
  ResetPasswordInput,
  TwoFactorLoginInput,
  TwoFactorLoginSession,
  UsernameAvailability,
} from '../types/auth';

export const MFA_REQUIRED_MESSAGE =
  'Tu cuenta tiene activada la verificación en dos pasos. Por ahora, iniciá sesión desde la web.';

/**
 * Lo lanza authApi.login cuando la cuenta pide el segundo factor: quien todavía no
 * soporta 2FA muestra un mensaje claro en vez de tratar el desafío como una sesión.
 */
export class MfaRequiredError extends ApiError {
  constructor(public readonly challenge: MfaChallenge) {
    super(MFA_REQUIRED_MESSAGE, 200, null);
    this.name = 'MfaRequiredError';
  }
}

export function isMfaChallenge(response: LoginResponse): response is MfaChallenge {
  return (response as MfaChallenge).mfa_required === true;
}

async function loginWithPassword(input: LoginInput): Promise<LoginResponse> {
  return apiClient.post<LoginResponse>('/auth/login', input);
}

export const authApi = {
  register: (input: RegisterInput) => apiClient.post<AuthSession>('/auth/register', input),
  /** Login sin soporte de 2FA: si la cuenta pide el segundo factor lanza MfaRequiredError. */
  login: async (input: LoginInput): Promise<AuthSession> => {
    const response = await loginWithPassword(input);
    if (isMfaChallenge(response)) {
      throw new MfaRequiredError(response);
    }
    return response;
  },
  /** Login con soporte de 2FA: devuelve la sesión o el desafío (mfa_token). */
  loginWithPassword,
  /** Segundo paso del login. Público, sin Authorization: su 401 no toca la sesión. */
  loginTwoFactor: (input: TwoFactorLoginInput) =>
    apiClient.post<TwoFactorLoginSession>('/auth/login/2fa', input),
  logout: (session: AuthSession) =>
    apiClient.post<void>(
      '/auth/logout',
      { refresh_token: session.refresh_token },
      { headers: { Authorization: `Bearer ${session.access_token}` } },
    ),
  google: (input: GoogleLoginInput) => apiClient.post<GoogleLoginResult>('/auth/google', input),
  googleUsernameCheck: (input: GoogleUsernameInput) =>
    apiClient.post<UsernameAvailability>('/auth/google/username-check', input),
  /** Si entra a una cuenta existente con 2FA devuelve el desafío (ver isMfaChallenge). */
  googleComplete: (input: GoogleUsernameInput) =>
    apiClient.post<LoginResponse>('/auth/google/complete', input),
  forgotPassword: (input: ForgotPasswordInput) =>
    apiClient.post<MessageResponse>('/auth/password/forgot', input),
  resetPassword: (input: ResetPasswordInput) =>
    apiClient.post<MessageResponse>('/auth/password/reset', input),
};
