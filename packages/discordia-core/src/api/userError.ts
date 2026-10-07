import { ApiError } from './client';

// Only display messages written for users, never raw API or JavaScript errors.
export function getUserErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return 'Your session has expired. Log in again to continue.';
      case 403:
        return 'You do not have permission to do this.';
      case 429:
        return 'Please wait a moment before trying again.';
    }
  }

  return fallback;
}
