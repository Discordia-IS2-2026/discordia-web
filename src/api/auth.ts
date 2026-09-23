import { apiClient } from './client';
import type {
  AuthSession,
  ForgotPasswordInput,
  LoginInput,
  MessageResponse,
  RegisterInput,
  ResetPasswordInput,
} from '../types/auth';

export const authApi = {
  register: (input: RegisterInput) => apiClient.post<AuthSession>('/auth/register', input),
  login: (input: LoginInput) => apiClient.post<AuthSession>('/auth/login', input),
  logout: (session: AuthSession) =>
    apiClient.post<void>(
      '/auth/logout',
      { refresh_token: session.refresh_token },
      { headers: { Authorization: `Bearer ${session.access_token}` } },
    ),
  forgotPassword: (input: ForgotPasswordInput) =>
    apiClient.post<MessageResponse>('/auth/password/forgot', input),
  resetPassword: (input: ResetPasswordInput) =>
    apiClient.post<MessageResponse>('/auth/password/reset', input),
};