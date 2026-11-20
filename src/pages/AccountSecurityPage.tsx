import { useCallback, useEffect, useRef, useState } from 'react';

import { getUserErrorMessage, profileApi, useAuth } from '@discordia/core';
import { TwoFactorModal } from '../components/TwoFactorModal';
import { SpotifyConnectionCard } from '../features/activity/SpotifyConnectionCard';
import type { TwoFactorFlow } from '../components/TwoFactorModal';

type LoadState = 'loading' | 'ready' | 'error';

export const GOOGLE_ACCOUNT_TWO_FACTOR_MESSAGE =
  'Tu cuenta usa Google para iniciar sesión. Para protegerla con verificación en dos pasos, activala en tu cuenta de Google.';

export function AccountSecurityPage() {
  const { user, dismissRecoveryCodeNotice } = useAuth();
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isEnabled, setIsEnabled] = useState(false);
  // Cuentas solo de Google: el segundo factor lo da Google, no el 2FA de Discordia.
  const [hasPassword, setHasPassword] = useState(true);
  const [flow, setFlow] = useState<TwoFactorFlow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoadState('loading');
    setLoadError(null);
    try {
      const profile = await profileApi.getMe();
      if (current !== requestId.current) return;
      setIsEnabled(profile.two_factor_enabled === true);
      setHasPassword(profile.has_password !== false);
      setLoadState('ready');
    } catch (caughtError) {
      if (current !== requestId.current) return;
      setLoadError(
        getUserErrorMessage(caughtError, 'No pudimos cargar la seguridad de tu cuenta.'),
      );
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  function openFlow(next: TwoFactorFlow) {
    setNotice(null);
    setFlow(next);
  }

  return (
    <div className="servers-overview account-security">
      <div className="overview-heading">
        <div>
          <p className="section-kicker">Tu cuenta</p>
          <h1>Seguridad</h1>
          <p>Protegé el acceso a tu cuenta de Discordia.</p>
        </div>
      </div>

      <section aria-labelledby="two-factor-section-title" className="security-card">
        <div className="security-card-heading">
          <h2 id="two-factor-section-title">Verificación en dos pasos</h2>
          {loadState === 'ready' && (
            <span className={`security-status${isEnabled ? ' is-enabled' : ''}`}>
              {isEnabled ? 'Activada' : 'Desactivada'}
            </span>
          )}
        </div>
        <p>
          Al iniciar sesión, además de tu contraseña te pedimos un código de tu app autenticadora.
          Si alguien consigue tu contraseña, igual no puede entrar.
        </p>

        {loadState === 'loading' && <p role="status">Cargando…</p>}

        {loadState === 'error' && (
          <div className="two-factor-error">
            <p className="form-error" role="alert">
              {loadError}
            </p>
            <button className="secondary-button" onClick={() => void load()} type="button">
              Reintentar
            </button>
          </div>
        )}

        {loadState === 'ready' && !hasPassword && !isEnabled && (
          <p>{GOOGLE_ACCOUNT_TWO_FACTOR_MESSAGE}</p>
        )}

        {loadState === 'ready' && (hasPassword || isEnabled) && (
          <div className="security-card-actions">
            {isEnabled ? (
              <>
                <button
                  className="secondary-button"
                  onClick={() => openFlow('regenerate')}
                  type="button"
                >
                  Generar códigos nuevos
                </button>
                <button className="danger-button" onClick={() => openFlow('disable')} type="button">
                  Desactivar
                </button>
              </>
            ) : (
              <button className="primary-button" onClick={() => openFlow('enable')} type="button">
                Activar
              </button>
            )}
          </div>
        )}

        {notice && (
          <p className="security-notice" role="status">
            {notice}
          </p>
        )}
      </section>

      <SpotifyConnectionCard />

      {flow && (
        <TwoFactorModal
          accountEmail={user?.email ?? null}
          flow={flow}
          onClose={() => setFlow(null)}
          onDisabled={() => {
            setIsEnabled(false);
            setNotice('Desactivaste la verificación en dos pasos.');
          }}
          onEnabled={() => {
            setIsEnabled(true);
            setNotice('Activaste la verificación en dos pasos.');
          }}
          onRecoveryCodesRegenerated={() => {
            dismissRecoveryCodeNotice?.();
            setNotice('Generaste códigos de recuperación nuevos. Los anteriores ya no sirven.');
          }}
        />
      )}
    </div>
  );
}
