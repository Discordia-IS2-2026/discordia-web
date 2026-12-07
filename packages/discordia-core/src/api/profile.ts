import { apiClient } from './client';
import { getStoredSession } from '../auth/authStorage';
import type {
  Appearance,
  SoundPreferences,
  UpdateAppearanceInput,
  UpdateProfileInput,
  UserProfile,
} from '../types/profile';

function authHeaders(): HeadersInit {
  const session = getStoredSession();

  if (!session) {
    throw new Error('No hay una sesión activa.');
  }

  return { Authorization: `Bearer ${session.access_token}` };
}

export const profileApi = {
  getMe: () => apiClient.get<UserProfile>('/users/me', { headers: authHeaders() }),
  updateMe: (input: UpdateProfileInput) =>
    apiClient.put<UserProfile>('/users/me', input, { headers: authHeaders() }),
  /** Aparte de PUT /users/me: editar el perfil no pisa el tema elegido. */
  updateAppearance: (input: UpdateAppearanceInput) =>
    apiClient.put<Appearance>('/users/me/appearance', input, { headers: authHeaders() }),
  /** Tono de llamada (y su inicio) y sonido de mensaje. Aparte de PUT /users/me, como el tema. */
  updateSounds: (input: SoundPreferences) =>
    apiClient.put<SoundPreferences>('/users/me/sounds', input, { headers: authHeaders() }),
};
