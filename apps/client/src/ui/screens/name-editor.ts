// "Your name" on the Profile screen: the name shown on the global and friends boards. Signed-in
// players choose it (the same rules as the server, packages/shared/src/names.ts), once a day.
import { NAME_MAX, nameProblem, tidyName, type MeResponse } from '@one-job/shared';
import { button, h } from './dom';

export type NameEditorModel = {
  show: boolean; // signed-in players only
  current: string;
  /** Why they can't change it right now ("again in 5 h"), or ''. */
  locked: string;
  status: string;
  error: boolean;
};

export function nameEditorModel(
  me: MeResponse | null,
  now: number,
  status = '',
  error = false,
): NameEditorModel {
  if (me === null || me.kind === 'guest') {
    return { show: false, current: '', locked: '', status: '', error: false };
  }
  const at = me.nameChangeableAt === null ? 0 : Date.parse(me.nameChangeableAt);
  const hours = Math.ceil((at - now) / 3_600_000);
  return {
    show: true,
    current: me.displayName,
    locked: hours > 0 ? `You can change it again in ${hours} h.` : '',
    status,
    error,
  };
}

/** What to tell the player before sending, or null if the name can be sent. */
export function nameInputProblem(raw: string, current: string): string | null {
  const name = tidyName(raw);
  if (name === current) return 'That is already your name.';
  return nameProblem(name);
}

export type NameEditorActions = { save(name: string): void };

export function renderNameEditor(m: NameEditorModel, on: NameEditorActions): HTMLElement | null {
  if (!m.show) return null;
  const input = h('input', 'name-input');
  input.type = 'text';
  input.id = 'set-name';
  input.value = m.current;
  input.maxLength = NAME_MAX;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.disabled = m.locked !== '';
  const save = button('Save', () => on.save(input.value), { disabled: m.locked !== '' });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') on.save(input.value);
  });
  const label = h('label', '', 'Your name on the boards');
  label.htmlFor = input.id;
  return h(
    'div',
    'name-editor',
    label,
    h('div', 'name-row', input, save),
    h('p', m.error ? 'form-status error' : 'form-status', m.status !== '' ? m.status : m.locked),
  );
}
