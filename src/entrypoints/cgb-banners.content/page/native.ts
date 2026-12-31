import { useCallback, useEffect, useState } from 'react';
import { CATEGORIES, getChanged, isOneTime, isSameValues, type Device, type Values } from './model';
import { getControls, isBlank, readValues, type Control } from './parse';

/**
 * The hidden native form stays the only source of the page: the cards show its fields and write into them. Its own
 * scripts keep running, they load the categories, fill in saved settings and switch fields off.
 */

const getControl = (form: HTMLFormElement, name: string): Control | undefined =>
  getControls(form)
    .filter(control => control.name === name)
    .at(-1);

/** Hidden fields the page fills when the checkbox next to them is clicked. */
const SWITCHES: Record<string, string> = { access_restricted: 'accessRestricted', hide_on_mobile: 'hideOnMobile' };
const isSwitch = (name: string) => name in SWITCHES;

const fire = (element: Element, ...types: string[]) => {
  for (const type of types) element.dispatchEvent(new Event(type, { bubbles: true }));
};

function writeField(form: HTMLFormElement, name: string, value: string) {
  const control = getControl(form, name);
  if (!control || control.disabled) return;
  if (isSwitch(name)) {
    if (control.value !== value) document.getElementById(SWITCHES[name])?.click();
    return;
  }
  if (control instanceof HTMLSelectElement) {
    const picked = value ? value.split(',') : [];
    const options = Array.from(control.options);
    for (const option of options) option.selected = picked.includes(option.value);
    if (picked.length === 0 && !control.multiple) control.selectedIndex = options.findIndex(isBlank);
    fire(control, 'input', 'change');
  } else if (control.type === 'checkbox') {
    if ((control as HTMLInputElement).checked !== (value !== '')) control.click();
  } else if (control.type === 'radio') {
    const radio = getControls(form)
      .filter(item => item.name === name && item.value === value)
      .at(-1) as HTMLInputElement | undefined;
    if (radio && !radio.checked) radio.click();
  } else {
    control.value = value;
    // a text field reports the change when it is left, see `commit`
    fire(control, 'input', ...(control.type === 'color' ? ['change'] : []));
  }
}

/** Values of the server, also for fields only the live page has (the page's scripts add "Use for all"). */
const toBaseline = (stored: Values, live: Values): Values => ({
  ...Object.fromEntries(Object.keys(live).map(name => [name, ''])),
  ...stored,
});

export function useNativeForm(form: HTMLFormElement) {
  const [baseline, setBaseline] = useState(() => toBaseline(readValues(form, true), readValues(form)));
  const [values, setValues] = useState(() => readValues(form));

  const sync = useCallback(() => {
    const next = readValues(form);
    setValues(current => (isSameValues(current, next) ? current : next));
  }, [form]);

  useEffect(() => {
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    // the page's own scripts set values without an event
    const timer = setInterval(sync, 1000);
    sync();
    return () => {
      form.removeEventListener('input', sync);
      form.removeEventListener('change', sync);
      clearInterval(timer);
    };
  }, [form, sync]);

  const change = useCallback(
    (name: string, value: string) => {
      writeField(form, name, value);
      sync();
    },
    [form, sync],
  );

  /** A text field was left after an edit. */
  const commit = useCallback(
    (name: string) => {
      const control = getControl(form, name);
      if (control) fire(control, 'change', 'blur');
      sync();
    },
    [form, sync],
  );

  /** Takes over what the server has after a save. What was changed meanwhile, or not stored, stays as it is here. */
  const accept = useCallback(
    (stored: Values, sent: Values, unsaved: readonly string[]) => {
      const live = readValues(form);
      for (const name of getChanged(stored, live)) {
        if (name === CATEGORIES) continue;
        if (isOneTime(name) || (live[name] === sent[name] && !unsaved.includes(name)))
          writeField(form, name, stored[name]);
      }
      for (const name of Object.keys(live)) {
        if (isOneTime(name) && !(name in stored)) writeField(form, name, '');
      }
      setBaseline(toBaseline(stored, readValues(form)));
      sync();
    },
    [form, sync],
  );

  /** Another version of the server becomes the one the edits are compared with; the fields stay as they are. */
  const rebase = useCallback(
    (stored: Values) => {
      setBaseline(toBaseline(stored, readValues(form)));
      sync();
    },
    [form, sync],
  );

  const discard = useCallback(() => {
    // twice: a field can change others through the page's scripts
    for (let i = 0; i < 2; i++) {
      for (const name of getChanged(baseline, readValues(form))) {
        if (name !== CATEGORIES) writeField(form, name, baseline[name]);
      }
    }
    sync();
  }, [form, baseline, sync]);

  // the page's scripts load and pick the categories later: they are no edit
  const changed = getChanged(baseline, values).filter(name => name !== CATEGORIES);
  return {
    values,
    baseline,
    changed,
    change,
    commit,
    accept,
    rebase,
    discard,
    sync,
  };
}

export type NativeForm = ReturnType<typeof useNativeForm>;

export const takeOver = (form: HTMLFormElement, values: Values) => {
  for (const [name, value] of Object.entries(values)) writeField(form, name, value);
};
export const isDisabled = (form: HTMLFormElement, name: string) => !!getControl(form, name)?.disabled;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Without its options the list of categories would be sent empty, and the server would remove them all. */
export async function waitForCategories(form: HTMLFormElement) {
  const select = getControl(form, CATEGORIES);
  if (!(select instanceof HTMLSelectElement)) return;
  for (let i = 0; i < 40; i++) {
    if (Array.from(select.options).some(option => !isBlank(option))) return;
    await wait(250);
  }
  throw new Error('The categories of the page did not load, a save would remove them. Reload the page.');
}

/** Buttons under one code field; the page's scripts answer them. */
const codeButton = (form: HTMLFormElement, name: string, label: RegExp) =>
  Array.from(
    form
      .querySelector(`textarea[name="${CSS.escape(name)}"]`)
      ?.closest('tr')
      ?.querySelectorAll<HTMLInputElement>('input[type="button"]') ?? [],
  ).find(button => label.test(button.value));

/** The page's "Update" next to a code field: saves this code alone, in the background. */
export function pressCodeUpdate(form: HTMLFormElement, name: string): boolean {
  const button = codeButton(form, name, /^Update$/);
  button?.click();
  return !!button;
}

/** Opens the page's own preview, filled in by the server, in a new tab. */
export function openServerPreview(form: HTMLFormElement, device: Device, language: string): boolean {
  const button = codeButton(form, `${device === 'mobile' ? 'mobile_html' : 'html'}[${language}]`, /^Preview/);
  button?.click();
  return !!button;
}
