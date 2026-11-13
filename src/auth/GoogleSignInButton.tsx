import { useEffect, useRef, useState } from 'react';

import { getGoogleClientId, loadGoogleIdentityServices } from './googleIdentityServices';

interface GoogleSignInButtonProps {
  /** Recibe el ID token de Google. */
  onCredential: (idToken: string) => void;
  /** CA3: el script de Google no cargó (sin red, bloqueado o caído). */
  onUnavailable: () => void;
  disabled?: boolean;
}

/** Botón oficial de Google. Si no hay client ID configurado no se muestra. */
export function GoogleSignInButton({
  onCredential,
  onUnavailable,
  disabled = false,
}: GoogleSignInButtonProps) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const clientId = getGoogleClientId();
  // El callback de Google se registra una vez; las props pueden cambiar entre renders.
  const handlers = useRef({ onCredential, onUnavailable });
  handlers.current = { onCredential, onUnavailable };

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;

    loadGoogleIdentityServices()
      .then((googleId) => {
        if (cancelled || !container.current) return;
        googleId.initialize({
          client_id: clientId,
          callback: ({ credential }) => handlers.current.onCredential(credential),
          ux_mode: 'popup',
        });
        googleId.renderButton(container.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          logo_alignment: 'left',
          width: Math.min(container.current.clientWidth || 320, 400),
          locale: 'es',
        });
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('unavailable');
        handlers.current.onUnavailable();
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (!clientId || status === 'unavailable') {
    return null;
  }

  return (
    <div
      aria-busy={status === 'loading'}
      className={`google-signin${disabled ? ' is-disabled' : ''}`}
      data-testid="google-signin"
    >
      {status === 'loading' && <div aria-hidden className="google-signin-placeholder" />}
      <div ref={container} className="google-signin-button" />
    </div>
  );
}
