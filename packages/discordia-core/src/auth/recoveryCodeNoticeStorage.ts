import { getDiscordiaConfig } from '../config';

import type { RecoveryCodeNotice } from '../types/auth';

export const RECOVERY_CODE_NOTICE_KEY = 'discordia.auth.recovery-code-notice';

export function getStoredRecoveryCodeNotice(): RecoveryCodeNotice | null {
  try {
    const raw = getDiscordiaConfig().storage.getItem(RECOVERY_CODE_NOTICE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<RecoveryCodeNotice>;
    const remaining = parsed.recoveryCodesRemaining;
    return { recoveryCodesRemaining: typeof remaining === 'number' ? remaining : null };
  } catch {
    return null;
  }
}

export function storeRecoveryCodeNotice(notice: RecoveryCodeNotice): void {
  try {
    getDiscordiaConfig().storage.setItem(RECOVERY_CODE_NOTICE_KEY, JSON.stringify(notice));
  } catch {
    // El aviso se ve igual en esta instancia.
  }
}

export function removeStoredRecoveryCodeNotice(): void {
  try {
    getDiscordiaConfig().storage.removeItem(RECOVERY_CODE_NOTICE_KEY);
  } catch {
    // Ignorar: el aviso en memoria se limpia desde el provider.
  }
}
