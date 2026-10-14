/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_MESSAGING_URL: string;
  readonly VITE_RABBITMQ_WS_URL?: string;
  readonly VITE_MESSAGING_SOCKET_URL?: string;
  readonly VITE_NOTIFICATIONS_SOCKET_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
