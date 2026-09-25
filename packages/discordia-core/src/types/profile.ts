import type { RegisteredUser } from './auth';

export interface UserProfile extends RegisteredUser {
  bio: string | null;
  avatar_url: string | null;
}

export interface UpdateProfileInput {
  name: string;
  bio: string | null;
  avatar_url: string | null;
}
