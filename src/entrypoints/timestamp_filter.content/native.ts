import { toFormValues, type Period, type Query } from './filters';
import { findForm } from './parse';

/** Parts only the hidden native form can do. Its scripts listen to real DOM events, so pressing its controls works. */

/** Copies the filters into the native form. */
export function syncNativeForm(query: Query) {
  const controls = Array.from(findForm(document)?.elements ?? []);
  for (const [name, values] of toFormValues(query)) {
    for (const control of controls) {
      if (control instanceof HTMLSelectElement && control.name === name) {
        for (const option of Array.from(control.options)) option.selected = values.includes(option.value);
      } else if (control instanceof HTMLInputElement && control.name === name) {
        if (control.type === 'checkbox') control.checked = values.length > 0;
        else control.value = values[0] ?? '';
      }
    }
  }
}

/** Tells the native scripts about a new company or department: they may load other lists of people. */
export function announceChange(name: 'company_id' | 'dep[]') {
  const control = Array.from(findForm(document)?.elements ?? []).find(
    item => item instanceof HTMLSelectElement && item.name === name,
  );
  control?.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The rule of the billing period is only known to the native button. */
export function readBillingPeriod(): Period | null {
  const form = findForm(document);
  const button = form?.querySelector<HTMLInputElement>('[data-time="billingPeriod"]');
  const from = form?.querySelector<HTMLInputElement>('[name="date_from"]');
  const to = form?.querySelector<HTMLInputElement>('[name="date_to"]');
  if (!button || !from || !to) return null;
  from.value = '';
  to.value = '';
  button.click();
  return from.value && to.value ? { from: from.value, to: to.value } : null;
}

export type NativeTool = { label: string; press: () => void };

/** Buttons some accounts have next to the filters (reports). They read the native form. */
export function findTools(): NativeTool[] {
  const controls = findForm(document)?.querySelectorAll<HTMLElement>(
    'button, input[type="button"], input[type="submit"], a[onclick]',
  );
  return Array.from(controls ?? [])
    .filter(
      control => !control.matches('.timestamp_filter_button, [name="filter"], .ui-datepicker-trigger, .select2 *'),
    )
    .map(control => ({
      label: ((control as HTMLInputElement).value || control.textContent || control.title || '').trim(),
      press: () => control.click(),
    }))
    .filter(({ label }) => label !== '');
}
