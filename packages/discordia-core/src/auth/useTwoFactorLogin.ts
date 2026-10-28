import { useAuth } from './useAuth';

/** Login con 2FA desde el AuthProvider: signIn, completeMfaLogin y el aviso de CA4. */
export function useTwoFactorLogin() {
  const { signIn, completeMfaLogin, recoveryCodeNotice, dismissRecoveryCodeNotice } = useAuth();

  if (!signIn || !completeMfaLogin || !dismissRecoveryCodeNotice) {
    throw new Error('useTwoFactorLogin must be used within an AuthProvider');
  }

  return {
    signIn,
    completeMfaLogin,
    recoveryCodeNotice: recoveryCodeNotice ?? null,
    dismissRecoveryCodeNotice,
  };
}
