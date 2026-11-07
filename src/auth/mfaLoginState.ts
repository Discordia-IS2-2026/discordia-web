interface MfaLoginState {
  mfaToken: string;
}

/** Estado de navegación para llegar a /login con el desafío del 2FA ya pendiente. */
export const mfaLoginState = (mfaToken: string): MfaLoginState => ({ mfaToken });

export function readMfaLoginToken(state: unknown): string | null {
  const mfaToken = (state as Partial<MfaLoginState> | null)?.mfaToken;
  return typeof mfaToken === 'string' ? mfaToken : null;
}
