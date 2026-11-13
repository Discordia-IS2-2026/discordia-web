export type UserRole = 'user' | 'staff';

export interface RegisteredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AuthContextValue {
  user: RegisteredUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  login: (session: AuthSession) => void;
  logout: () => void;
  updateUser: (patch: Partial<RegisteredUser>) => void;
  // Login con 2FA. Opcionales para no romper los contextos armados a mano (tests, mobile):
  // AuthProvider siempre los provee; useTwoFactorLogin() los exige.
  /** Login con email y contraseña: entra directo o pide el segundo factor. */
  signIn?: (input: LoginInput) => Promise<SignInResult>;
  /** Segundo paso: el código TOTP o un código de recuperación. */
  completeMfaLogin?: (mfaToken: string, code: string) => Promise<TwoFactorLoginSession>;
  /** Aviso pendiente de haber entrado con un código de recuperación (CA4), o null. */
  recoveryCodeNotice?: RecoveryCodeNotice | null;
  dismissRecoveryCodeNotice?: () => void;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthSession {
  user: RegisteredUser;
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

/** Respuesta del login (contraseña o Google) cuando la cuenta tiene 2FA: todavía no hay sesión. */
export interface MfaChallenge {
  mfa_required: true;
  mfa_token: string;
  /** Segundos que tiene el mfa_token para usarse. */
  expires_in: number;
}

export type LoginResponse = AuthSession | MfaChallenge;

export interface TwoFactorLoginInput {
  mfa_token: string;
  /** TOTP de 6 dígitos o código de recuperación (XXXX-XXXX-XXXX-XXXX). */
  code: string;
}

/** Respuesta de POST /auth/login/2fa: la sesión más si se usó un código de recuperación. */
export interface TwoFactorLoginSession extends AuthSession {
  recovery_code_used: boolean;
  /** Solo al usar un código de recuperación: cuántos quedan. */
  recovery_codes_remaining: number | null;
}

export type SignInResult =
  | { status: 'authenticated' }
  | { status: 'mfa_required'; mfaToken: string; expiresIn: number };

export interface RecoveryCodeNotice {
  recoveryCodesRemaining: number | null;
}

export interface TwoFactorPasswordInput {
  password: string;
}

export interface TwoFactorSetupResponse {
  /** URI otpauth:// para el QR. */
  otpauth_uri: string;
  /** El mismo secreto, para cargarlo a mano. */
  secret: string;
}

export interface TwoFactorConfirmInput {
  code: string;
}

/** Códigos de recuperación de un solo uso: el backend los devuelve una sola vez. */
export interface RecoveryCodesResponse {
  recovery_codes: string[];
}

export interface MessageResponse {
  message: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  new_password: string;
  new_password_confirmation: string;
}

// Login con Google.

export interface GoogleLoginInput {
  /** ID token que devuelve Google Identity Services (web) o Google Sign-In (Android). */
  id_token: string;
}

/** Primer login con Google sin cuenta: falta elegir el nombre de usuario. */
export interface GoogleUsernameRequired {
  status: 'username_required';
  /** Token corto (15 min) que habilita `/auth/google/complete`. */
  signup_token: string;
  email: string;
  suggested_name: string;
  avatar_url: string | null;
}

/** Login con Google de una cuenta con 2FA: se completa con `completeMfaLogin`. */
export interface GoogleMfaRequired extends MfaChallenge {
  status: 'mfa_required';
}

export type GoogleLoginResult =
  | { status: 'authenticated'; session: AuthSession }
  | GoogleUsernameRequired
  | GoogleMfaRequired;

export interface GoogleUsernameInput {
  signup_token: string;
  name: string;
}

export interface UsernameAvailability {
  name: string;
  available: boolean;
}
