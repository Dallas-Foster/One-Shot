// Tiny DOM helpers for the plain HTML/CSS screens (CLAUDE.md stack: no UI framework).

type Child = Node | string | null | false;

/** Create an element with a class and children; strings become text nodes. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  for (const c of children) {
    if (c === null || c === false) continue;
    e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return e;
}

export type ButtonOpts = { primary?: boolean; disabled?: boolean; note?: string };

/** A real <button>, so Tab, Enter and Space work without extra code. */
export function button(label: string, onClick: () => void, o: ButtonOpts = {}): HTMLButtonElement {
  const b = h('button', o.primary === true ? 'btn btn-primary' : 'btn', label);
  b.type = 'button';
  b.disabled = o.disabled === true;
  if (o.note !== undefined) b.append(h('small', 'btn-note', o.note));
  b.addEventListener('click', () => {
    if (!b.disabled) onClick();
  });
  return b;
}

/** Replace root's contents with a screen panel and return it; focuses the first primary button. */
export function mount(root: HTMLElement, name: string, ...children: Child[]): HTMLElement {
  const panel = h('section', `screen screen-${name}`, ...children);
  root.replaceChildren(panel);
  root.hidden = false;
  const first = panel.querySelector<HTMLButtonElement>(
    '.btn-primary:not(:disabled), .btn:not(:disabled)',
  );
  first?.focus({ preventScroll: true });
  return panel;
}

/** A chrome-lettered heading. data-text feeds the silver overlay layer in styles.css. */
export function chrome(tag: 'h1' | 'h2', text: string, cls = ''): HTMLElement {
  const e = h(tag, `chrome ${cls}`.trim(), text);
  e.dataset.text = text;
  return e;
}

/** A label: value row for boards and splits. */
export function rowEl(cls: string, ...cells: string[]): HTMLElement {
  return h('li', cls, ...cells.map((c) => h('span', '', c)));
}
