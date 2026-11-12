/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_MESSAGING_URL: string;
  readonly VITE_RABBITMQ_WS_URL?: string;
  readonly VITE_MESSAGING_SOCKET_URL?: string;
  readonly VITE_NOTIFICATIONS_SOCKET_URL?: string;
  /** Client ID OAuth "Web" de Google. Sin él no se muestra "Continuar con Google". */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** "api": Premium contra discordia-billing (vía gateway). Por defecto, mock. */
  readonly VITE_PREMIUM_SOURCE?: 'api' | 'mock';
  /** Solo con el mock: resultado simulado del pago (approve | pending | reject). */
  readonly VITE_PREMIUM_MOCK_OUTCOME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
