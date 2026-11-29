// Lets plain `node` run the repo's TypeScript tools (node --import ./ts-register.mjs file.ts).
// Node strips the types itself; this only adds a resolve hook, because the sources import
// './building' without an extension (bundler style), which Node's ESM resolver rejects.
import { register } from 'node:module';

register('./ts-resolve-hook.mjs', import.meta.url);
