// Plain-text HUD for T11 so a dry run can be played to the end with placeholder cubes. T12
// replaces it with the real HUD overlay. All values come from the RunView.
import {
  Gadget,
  InteractKind,
  RunStatus,
  TICK_HZ,
  scoreFor,
  type Building,
  type RunView,
} from '@one-job/sim';

export const GADGET_NAMES: readonly string[] = ['none', 'Decoy', 'EMP', 'Smoke', 'Cutter'];
const INTERACT_NAMES: Readonly<Record<number, string>> = {
  [InteractKind.Door]: 'Door',
  [InteractKind.Keycard]: 'Keycard',
  [InteractKind.Loot]: 'Loot',
  [InteractKind.Glass]: 'Cutting glass',
  [InteractKind.Dial]: 'Dial',
  [InteractKind.Drill]: 'Drill',
};

/** Money is in thousands of dollars: 850 → "$850K", 4180 → "$4.18M". */
export function formatMoney(thousands: number): string {
  if (thousands >= 1000) return `$${(thousands / 1000).toFixed(2)}M`;
  return `$${thousands}K`;
}

/** Ticks as m:ss, rounding up so 0:00 means time is up. */
export function formatClock(ticks: number): string {
  const secs = Math.ceil(Math.max(0, ticks) / TICK_HZ);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

export type HudUi = { gadget: number; sneak: boolean };

/** HUD lines for the current view. */
export function hudLines(v: RunView, b: Building, ui: HudUi): string[] {
  const p = v.player;
  const bags = v.lootTaken.filter(Boolean).length;
  const keys = [p.keycards.red ? 'red' : '', p.keycards.blue ? 'blue' : ''].filter(Boolean);
  const top = [
    `Floor ${p.floor}`,
    `Heat ${v.heat}`,
    `Bags ${bags} · ${formatMoney(p.carriedValue)}`,
    v.policeClock === null ? null : `POLICE ${formatClock(v.policeClock)}`,
    v.clean ? 'clean' : 'seen',
    ui.sneak ? 'SNEAK' : null,
    keys.length > 0 ? `keys: ${keys.join('+')}` : null,
  ];
  const slots = [Gadget.Decoy, Gadget.Emp, Gadget.Smoke, Gadget.Cutter].map((g) => {
    const label = `${g} ${GADGET_NAMES[g]} ×${p.charges[g] ?? 0}`;
    return g === ui.gadget ? `[${label}]` : label;
  });
  const lines = [top.filter((s) => s !== null).join('  ·  '), slots.join('   ')];

  const vault = v.vault;
  if (!vault.open && (p.floor === b.vault.floor || vault.stage > 0 || vault.drillTicks > 0)) {
    const target = b.vault.code[vault.stage];
    const state =
      vault.drillTicks > 0
        ? `drilling ${formatClock(vault.drillTicks)}`
        : vault.lockoutTicks > 0
          ? 'LOCKED OUT'
          : `dial ${String(vault.dial).padStart(2, '0')}`;
    lines.push(`Vault: ${state} · ${vault.stage}/3 · next ${target ?? '-'}`);
  } else if (vault.open) {
    lines.push('Vault: OPEN');
  }

  const name = INTERACT_NAMES[p.interact.kind];
  if (name !== undefined && p.interact.total > 0) {
    lines.push(`${name} ${p.interact.progress}/${p.interact.total}`);
  }
  return lines;
}

/** Title and detail for the end-of-run overlay, or null while running. */
export function resultLines(v: RunView): { title: string; detail: string } | null {
  if (v.status === RunStatus.Running) return null;
  const score = formatMoney(scoreFor(v.player.carriedValue, v.status, v.clean));
  const time = formatClock(v.tick);
  if (v.status === RunStatus.Escaped) {
    return {
      title: v.clean ? 'ESCAPED · Clean getaway' : 'ESCAPED',
      detail: `${score} in ${time}`,
    };
  }
  return { title: 'CAUGHT', detail: `Kept ${score} after ${time}` };
}

export type DebugHud = { update(v: RunView, ui: HudUi, paused: boolean): void };

export function createDebugHud(hud: HTMLElement, overlay: HTMLElement, b: Building): DebugHud {
  let lastHud = '';
  let lastOverlay = '';
  return {
    update(v, ui, paused) {
      const text = hudLines(v, b, ui).join('\n');
      if (text !== lastHud) hud.textContent = lastHud = text;
      const r = resultLines(v);
      const o = r
        ? `${r.title}\n${r.detail}\n\nR: new dry run`
        : paused
          ? 'PAUSED\n\nEsc: resume · R: restart'
          : '';
      if (o !== lastOverlay) {
        overlay.textContent = lastOverlay = o;
        overlay.hidden = o === '';
      }
    },
  };
}
