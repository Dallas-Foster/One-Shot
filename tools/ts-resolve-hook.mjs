// Resolve hook loaded by ts-register.mjs: retries a relative import with no file extension as
// `<specifier>.ts`. Everything else resolves as Node normally would.
const HAS_EXTENSION = /\.[a-z]+$/i;

/** @type {import('node:module').ResolveHook} */
export async function resolve(specifier, context, nextResolve) {
  const relative = specifier.startsWith('./') || specifier.startsWith('../');
  if (!relative || HAS_EXTENSION.test(specifier)) return nextResolve(specifier, context);
  try {
    return await nextResolve(`${specifier}.ts`, context);
  } catch {
    return nextResolve(specifier, context);
  }
}
