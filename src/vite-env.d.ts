/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_MESSAGING_URL: string;
  readonly VITE_RABBITMQ_WS_URL?: string;
  readonly VITE_MESSAGING_SOCKET_URL?: string;
  readonly VITE_NOTIFICATIONS_SOCKET_URL?: string;
  /** Client ID OAuth "Web" de Google. Sin él no se muestra "Continuar con Google". */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
