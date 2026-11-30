// CLIENT_ORIGINS entries are exact origins (`https://onejob.example`) or one-level-or-deeper
// subdomain wildcards (`https://*.crazygames.com`, which does not match the bare domain).

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function originMatcher(origins: readonly string[]): (origin: string) => boolean {
  const exact = new Set<string>();
  const patterns: RegExp[] = [];
  for (const entry of origins) {
    const origin = entry.replace(/\/+$/, '').toLowerCase();
    const star = origin.indexOf('://*.');
    if (star === -1) {
      exact.add(origin);
      continue;
    }
    const scheme = origin.slice(0, star);
    const host = origin.slice(star + '://*.'.length);
    patterns.push(new RegExp(`^${escapeRegExp(scheme)}://([a-z0-9-]+\\.)+${escapeRegExp(host)}$`));
  }
  return (origin) => {
    const o = origin.toLowerCase();
    return exact.has(o) || patterns.some((p) => p.test(o));
  };
}
