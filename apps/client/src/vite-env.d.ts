/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Server base URL, e.g. https://api.example.com (see apps/client/.env.example). */
  readonly VITE_API_URL?: string;
  /** PostHog project key; analytics are off without it (and until the player agrees). */
  readonly VITE_POSTHOG_KEY?: string;
  /** PostHog ingestion host, default https://us.i.posthog.com (EU projects: https://eu.i.posthog.com). */
  readonly VITE_POSTHOG_HOST?: string;
  /** Sentry DSN for error reports; off without it. */
  readonly VITE_SENTRY_DSN?: string;
}

/** The commit this build came from, or "dev" (vite.config.ts releaseTag). */
declare const __RELEASE__: string;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
