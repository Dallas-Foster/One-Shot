// The vault lock on the HUD: three rings (outer = first) round a fixed marker line at the top.
// The ring being worked turns with its green arc; solved rings glow green, later ones wait dim.
// An SVG built once; each frame writes only the active ring's turn and the ring states.
import type { VaultPanel } from './hud-model';

const NS = 'http://www.w3.org/2000/svg';
/** Ring radii in the -50…50 view box, outer (ring 0) first. */
export const RING_RADII = [40, 31, 22] as const;

function svg(tag: string, attrs: Record<string, string>, parent: Element): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
}

/** SVG rotate() for an arc centred `centre` degrees clockwise from the top, `half` either side. */
export function arcTransform(centre: number, half: number): string {
  return `rotate(${Math.round((centre - 90 - half) * 10) / 10})`;
}

export type LockRing = { readonly element: SVGElement; update(p: VaultPanel): void };

export function createLockRing(parent: Element): LockRing {
  const root = svg('svg', { class: 'hud-lock', viewBox: '-50 -50 100 100' }, parent);
  const rings = RING_RADII.map((r) => {
    const g = svg('g', { class: 'lock-ring' }, root);
    svg('circle', { class: 'lock-track', r: String(r), pathLength: '360' }, g);
    const arc = svg('circle', { class: 'lock-arc', r: String(r), pathLength: '360' }, g);
    return { g, arc };
  });
  svg('line', { class: 'lock-marker', x1: '0', y1: '-47', x2: '0', y2: '-16' }, root);
  /** Writes an attribute only when it changed; one cache slot per (ring, element, attribute). */
  const written = new Map<string, string>();
  const write = (e: Element, i: number, name: string, v: string): void => {
    const k = `${i}:${e.tagName}:${name}`;
    if (written.get(k) === v) return;
    written.set(k, v);
    e.setAttribute(name, v);
  };

  return {
    element: root,
    update(p) {
      rings.forEach(({ g, arc }, i) => {
        const state =
          i < p.stage ? 'done' : i > p.stage ? 'waiting' : p.state === 'ring' ? 'active' : p.state;
        write(g, i, 'data-state', state);
        if (i !== p.stage) return;
        write(arc, i, 'stroke-dasharray', `${p.halfArc * 2} ${360 - p.halfArc * 2}`);
        write(arc, i, 'transform', arcTransform(p.arc + p.angle, p.halfArc));
      });
    },
  };
}
