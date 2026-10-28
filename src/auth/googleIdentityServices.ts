// Carga de Google Identity Services (el script del botón "Continuar con Google").
// https://developers.google.com/identity/gsi/web/reference/js-reference

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
// CA3: si Google no responde en este tiempo, se ofrece email y contraseña.
const GIS_LOAD_TIMEOUT_MS = 8000;

interface CredentialResponse {
  credential: string;
}

interface GoogleButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}

export interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (parent: HTMLElement, options: GoogleButtonOptions) => void;
  disableAutoSelect: () => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

let loading: Promise<GoogleAccountsId> | null = null;

export function getGoogleClientId(): string | undefined {
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
}

/** Carga el script una sola vez. Rechaza si no carga o tarda demasiado (CA3). */
export function loadGoogleIdentityServices(): Promise<GoogleAccountsId> {
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }

  if (!loading) {
    loading = new Promise<GoogleAccountsId>((resolve, reject) => {
      const script = document.createElement('script');
      const timer = window.setTimeout(
        () => fail(new Error('Google tardó demasiado en responder')),
        GIS_LOAD_TIMEOUT_MS,
      );

      function fail(error: Error) {
        window.clearTimeout(timer);
        script.remove();
        // Permite reintentar en el próximo montaje.
        loading = null;
        reject(error);
      }

      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        window.clearTimeout(timer);
        if (window.google?.accounts?.id) {
          resolve(window.google.accounts.id);
        } else {
          fail(new Error('Google Identity Services no se inicializó'));
        }
      };
      script.onerror = () => fail(new Error('No se pudo cargar Google Identity Services'));
      document.head.appendChild(script);
    });
  }

  return loading;
}
