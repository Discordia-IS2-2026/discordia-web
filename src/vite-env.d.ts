/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_MESSAGING_URL: string;
  readonly VITE_RABBITMQ_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
