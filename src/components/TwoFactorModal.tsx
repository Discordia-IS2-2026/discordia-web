import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';

import { twoFactorApi } from '@discordia/core';
import type { TwoFactorSetupResponse } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';
import { describeTwoFactorError } from './twoFactorMessages';
import type { TwoFactorFailure } from './twoFactorMessages';

export type TwoFactorFlow = 'enable' | 'regenerate' | 'disable';
type Step = 'password' | 'scan' | 'codes';

interface TwoFactorModalProps {
  flow: TwoFactorFlow;
  /** Va en el encabezado del .txt de los códigos. */
  accountEmail: string | null;
  onClose: () => void;
  onEnabled: () => void;
  onDisabled: () => void;
  onRecoveryCodesRegenerated: () => void;
}

const TOTP_LENGTH = 6;

const CLOSE_CODES_CONFIRMATION =
  '¿Ya guardaste los códigos de recuperación? No se van a volver a mostrar.';

function formatLongDate(date: Date): string {
  return date.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
}

function isoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function recoveryCodesFile(codes: string[], accountEmail: string | null, date: Date) {
  const header = [
    'Discordia - Códigos de recuperación de la verificación en dos pasos',
    ...(accountEmail ? [`Cuenta: ${accountEmail}`] : []),
    `Generados el ${formatLongDate(date)}`,
    '',
    'Cada código sirve una sola vez para iniciar sesión si no tenés tu app autenticadora.',
    'Guardalos en un lugar seguro: no se van a volver a mostrar.',
    '',
  ];
  return {
    name: `discordia-codigos-de-recuperacion-${isoDate(date)}.txt`,
    content: [...header, ...codes, ''].join('\n'),
  };
}

function downloadTextFile(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** El secreto en grupos de 4, más fácil de tipear a mano (las apps ignoran los espacios). */
function groupSecret(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

export function TwoFactorModal({
  flow,
  accountEmail,
  onClose,
  onEnabled,
  onDisabled,
  onRecoveryCodesRegenerated,
}: TwoFactorModalProps) {
  const [step, setStep] = useState<Step>('password');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetupResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState<TwoFactorFailure | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const busyRef = useRef(false);
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const requestClose = useCallback(() => {
    if (busyRef.current) return;
    if (step === 'codes' && !window.confirm(CLOSE_CODES_CONFIRMATION)) return;
    onClose();
  }, [onClose, step]);
  const lightDismiss = useLightDismiss<HTMLDivElement>(requestClose);

  useEffect(() => {
    const previousFocus = document.activeElement;
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  // Foco al cambiar de paso: el campo de contraseña o el título del paso nuevo.
  useEffect(() => {
    if (step === 'password') passwordRef.current?.focus();
    else headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [requestClose]);

  async function run(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    retryRef.current = action;
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (caughtError) {
      const failure = describeTwoFactorError(caughtError);
      if (failure.problemType === 'mfa-setup-not-pending') {
        // El setup venció: se vuelve a empezar desde la contraseña.
        setSetup(null);
        setCode('');
        setStep('password');
      }
      setError(failure);
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  }

  function showRecoveryCodes(codes: string[]) {
    setRecoveryCodes(codes);
    setCopyStatus(null);
    setStep('codes');
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = password;
    void run(async () => {
      if (flow === 'enable') {
        const response = await twoFactorApi.setup({ password: typed });
        setPassword('');
        setCode('');
        setSetup(response);
        setStep('scan');
      } else if (flow === 'regenerate') {
        const response = await twoFactorApi.regenerateRecoveryCodes({ password: typed });
        setPassword('');
        onRecoveryCodesRegenerated();
        showRecoveryCodes(response.recovery_codes);
      } else {
        await twoFactorApi.disable({ password: typed });
        onDisabled();
        onClose();
      }
    });
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = code;
    void run(async () => {
      const response = await twoFactorApi.confirm({ code: typed });
      // Ya está activo aunque después cierre sin mirar los códigos.
      onEnabled();
      showRecoveryCodes(response.recovery_codes);
    });
  }

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(done);
    } catch {
      setCopyStatus('No pudimos copiar. Seleccioná el texto y copialo a mano.');
    }
  }

  function download() {
    const file = recoveryCodesFile(recoveryCodes, accountEmail, new Date());
    downloadTextFile(file.name, file.content);
    setCopyStatus('Descargamos el archivo con los códigos.');
  }

  const errorBlock = error && (
    <div className="two-factor-error">
      <p className="form-error" id="two-factor-error" role="alert">
        {error.message}
      </p>
      {error.canRetry && (
        <button
          className="secondary-button"
          disabled={isBusy}
          onClick={() => retryRef.current && void run(retryRef.current)}
          type="button"
        >
          {isBusy ? 'Reintentando...' : 'Reintentar'}
        </button>
      )}
    </div>
  );

  const stepLabel =
    flow === 'enable' ? `Paso ${{ password: 1, scan: 2, codes: 3 }[step]} de 3` : null;

  let title: string;
  let content: ReactNode;

  if (step === 'password') {
    const copyByFlow = {
      enable: {
        title: 'Activar la verificación en dos pasos',
        description:
          'Además de tu contraseña, vas a necesitar un código de tu app autenticadora para iniciar sesión. Ingresá tu contraseña para empezar.',
        submit: 'Continuar',
        busy: 'Verificando...',
      },
      regenerate: {
        title: 'Generar códigos nuevos',
        description:
          'Los códigos de recuperación anteriores dejan de servir apenas generes los nuevos. Ingresá tu contraseña para continuar.',
        submit: 'Generar códigos nuevos',
        busy: 'Generando...',
      },
      disable: {
        title: 'Desactivar la verificación en dos pasos',
        description:
          'Al desactivarla, el inicio de sesión va a dejar de pedirte el código de tu app autenticadora y tus códigos de recuperación dejan de servir. Ingresá tu contraseña para confirmar.',
        submit: 'Desactivar',
        busy: 'Desactivando...',
      },
    }[flow];
    title = copyByFlow.title;
    content = (
      <>
        <p>{copyByFlow.description}</p>
        <form
          aria-describedby={error ? 'two-factor-error' : undefined}
          className="two-factor-form"
          onSubmit={submitPassword}
        >
          <label htmlFor="two-factor-password">Contraseña</label>
          <input
            aria-invalid={error?.problemType === 'invalid-password' ? true : undefined}
            autoComplete="current-password"
            disabled={isBusy}
            id="two-factor-password"
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
            ref={passwordRef}
            required
            type="password"
            value={password}
          />
          {errorBlock}
          <div className="modal-actions">
            <button className="secondary-button" disabled={isBusy} onClick={onClose} type="button">
              Cancelar
            </button>
            <button
              className={flow === 'disable' ? 'danger-button' : 'primary-button'}
              disabled={isBusy || !password}
              type="submit"
            >
              {isBusy ? copyByFlow.busy : copyByFlow.submit}
            </button>
          </div>
        </form>
      </>
    );
  } else if (step === 'scan' && setup) {
    title = 'Escaneá el código QR';
    content = (
      <>
        <p>Escaneá el código con tu app autenticadora (por ejemplo, Google Authenticator).</p>
        <div className="two-factor-qr">
          <QRCodeSVG
            aria-label="Código QR para agregar tu cuenta de Discordia a la app autenticadora"
            marginSize={2}
            role="img"
            size={184}
            title="Código QR para agregar tu cuenta de Discordia a la app autenticadora"
            value={setup.otpauth_uri}
          />
        </div>
        <p className="field-help">Si no podés escanearlo, ingresá esta clave en la app:</p>
        <div className="two-factor-secret">
          <code aria-label="Clave para cargar a mano">{groupSecret(setup.secret)}</code>
          <button
            className="secondary-button"
            onClick={() => void copy(setup.secret, 'Clave copiada.')}
            type="button"
          >
            Copiar
          </button>
        </div>
        {copyStatus && (
          <p className="field-help" role="status">
            {copyStatus}
          </p>
        )}
        <form
          aria-describedby={error ? 'two-factor-error' : undefined}
          className="two-factor-form"
          onSubmit={submitCode}
        >
          <label htmlFor="two-factor-code">Código de 6 dígitos de la app</label>
          <input
            aria-invalid={error?.problemType === 'invalid-mfa-code' ? true : undefined}
            autoComplete="one-time-code"
            disabled={isBusy}
            id="two-factor-code"
            inputMode="numeric"
            maxLength={TOTP_LENGTH}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, '').slice(0, TOTP_LENGTH));
              setError(null);
            }}
            pattern="[0-9]{6}"
            placeholder="123456"
            required
            type="text"
            value={code}
          />
          {errorBlock}
          <div className="modal-actions">
            <button className="secondary-button" disabled={isBusy} onClick={onClose} type="button">
              Cancelar
            </button>
            <button
              className="primary-button"
              disabled={isBusy || code.length !== TOTP_LENGTH}
              type="submit"
            >
              {isBusy ? 'Verificando...' : 'Activar'}
            </button>
          </div>
        </form>
      </>
    );
  } else {
    title = 'Guardá tus códigos de recuperación';
    content = (
      <>
        <p>
          Si perdés el acceso a tu app autenticadora, cada uno de estos códigos te deja iniciar
          sesión una vez.
          {flow === 'regenerate' && ' Los códigos anteriores ya no sirven.'}
        </p>
        <p className="two-factor-warning">
          Guardalos en un lugar seguro: no se van a volver a mostrar.
        </p>
        <ol aria-label="Códigos de recuperación" className="recovery-codes-list">
          {recoveryCodes.map((recoveryCode) => (
            <li key={recoveryCode}>
              <code>{recoveryCode}</code>
            </li>
          ))}
        </ol>
        <div className="two-factor-code-actions">
          <button
            className="secondary-button"
            onClick={() => void copy(recoveryCodes.join('\n'), 'Códigos copiados.')}
            type="button"
          >
            Copiar todos
          </button>
          <button className="secondary-button" onClick={download} type="button">
            Descargar
          </button>
        </div>
        {copyStatus && (
          <p className="field-help" role="status">
            {copyStatus}
          </p>
        )}
        <div className="modal-actions">
          <button className="primary-button" onClick={onClose} type="button">
            Ya los guardé
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="modal-backdrop" {...lightDismiss}>
      <section
        aria-busy={isBusy}
        aria-labelledby="two-factor-title"
        aria-modal="true"
        className="modal two-factor-modal"
        role="dialog"
      >
        {stepLabel && <p className="eyebrow">{stepLabel}</p>}
        <h2 id="two-factor-title" ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {content}
      </section>
    </div>
  );
}
