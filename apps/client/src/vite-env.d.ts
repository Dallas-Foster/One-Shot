/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Server base URL, e.g. https://api.example.com (see apps/client/.env.example). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
