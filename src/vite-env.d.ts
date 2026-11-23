/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_MESSAGING_URL: string;
  readonly VITE_RABBITMQ_WS_URL?: string;
  readonly VITE_MESSAGING_SOCKET_URL?: string;
  readonly VITE_NOTIFICATIONS_SOCKET_URL?: string;
  /** Client ID OAuth "Web" de Google. Sin él no se muestra "Continuar con Google". */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Premium contra discordia-billing vía Gateway por defecto; mock explícito solo en dev. */
  readonly VITE_PREMIUM_SOURCE?: 'api' | 'mock';
  /** Comprador MP de prueba; definirlo solo si billing usa cuentas de prueba. No es un secreto. */
  readonly VITE_PREMIUM_TEST_PAYER_EMAIL?: string;
  /** Solo con el mock: resultado simulado del pago (approve | pending | reject). */
  readonly VITE_PREMIUM_MOCK_OUTCOME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
