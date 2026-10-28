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

export type GoogleLoginResult =
  | { status: 'authenticated'; session: AuthSession }
  | GoogleUsernameRequired;

export interface GoogleUsernameInput {
  signup_token: string;
  name: string;
}

export interface UsernameAvailability {
  name: string;
  available: boolean;
}
