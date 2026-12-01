import { defineConfig, type Plugin } from 'vite';

export const CRAZYGAMES_SDK = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

/** Two builds (docs/spec-money.md): only `--mode crazygames` loads the CrazyGames SDK script. */
function crazyGamesSdk(mode: string): Plugin {
  return {
    name: 'one-job-crazygames-sdk',
    transformIndexHtml: () =>
      mode === 'crazygames'
        ? [{ tag: 'script', attrs: { src: CRAZYGAMES_SDK }, injectTo: 'head-prepend' }]
        : [],
  };
}

/**
 * The build's release tag for analytics and error reports: the commit Cloudflare is building
 * (Workers Builds or Pages), else "dev".
 */
export function releaseTag(env: Record<string, string | undefined>): string {
  const sha = env['WORKERS_CI_COMMIT_SHA'] ?? env['CF_PAGES_COMMIT_SHA'] ?? '';
  return sha === '' ? 'dev' : sha.slice(0, 7);
}
const processEnv = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
  ?.env;

// Building JSON is imported from ../../content; Vite's default fs.allow is the workspace root.
export default defineConfig(({ mode }) => ({
  plugins: [crazyGamesSdk(mode)],
  define: { __RELEASE__: JSON.stringify(releaseTag(processEnv ?? {})) },
  // .glb models: lets tests import them with ?inline (the game itself fetches them from /assets).
  assetsInclude: ['**/*.glb'],
  build: {
    target: 'es2022',
    // three.js alone is ~550 kB minified (~150 kB gzipped); the budget is JS ≤ 1 MB gzipped.
    chunkSizeWarningLimit: 800,
    outDir: mode === 'crazygames' ? 'dist-crazygames' : 'dist',
  },
  server: { port: 5173 },
}));
