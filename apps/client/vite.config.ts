import { defineConfig } from 'vite';

// Building JSON is imported from ../../content; Vite's default fs.allow is the workspace root.
export default defineConfig({
  // .glb models: lets tests import them with ?inline (the game itself fetches them from /assets).
  assetsInclude: ['**/*.glb'],
  build: {
    target: 'es2022',
    // three.js alone is ~550 kB minified (~150 kB gzipped); the budget is JS ≤ 1 MB gzipped.
    chunkSizeWarningLimit: 800,
  },
  server: { port: 5173 },
});
