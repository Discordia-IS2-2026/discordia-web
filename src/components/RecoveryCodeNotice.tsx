import { Link } from 'react-router-dom';

import { useAuth } from '@discordia/core';
import { ACCOUNT_SECURITY_PATH } from '../routes/paths';

function remainingText(remaining: number | null): string {
  if (remaining === null) {
    return '';
  }
  return remaining === 1 ? ' Te queda 1.' : ` Te quedan ${remaining}.`;
}

/**
 * CA4: después de entrar con un código de recuperación. Queda visible (no se cierra
 * solo) hasta que la persona lo cierra o va a la seguridad de la cuenta.
 */
export function RecoveryCodeNotice() {
  const { recoveryCodeNotice, dismissRecoveryCodeNotice } = useAuth();

  if (!recoveryCodeNotice || !dismissRecoveryCodeNotice) {
    return null;
  }

  return (
    <div className="recovery-code-notice" role="status">
      <span>
        Usaste un código de recuperación.
        {remainingText(recoveryCodeNotice.recoveryCodesRemaining)} Te recomendamos generar
        códigos nuevos.{' '}
        <Link onClick={dismissRecoveryCodeNotice} to={ACCOUNT_SECURITY_PATH}>
          Ir a la seguridad de la cuenta
        </Link>
      </span>
      <button aria-label="Cerrar aviso" onClick={dismissRecoveryCodeNotice} type="button">
        ×
      </button>
    </div>
  );
}
