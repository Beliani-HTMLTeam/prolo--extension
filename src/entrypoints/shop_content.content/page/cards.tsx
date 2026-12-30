import { useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { config } from '@/config/prolo';
import {
  fieldName,
  LANGUAGE_FIELDS,
  labelOf,
  SIMPLE_FIELDS,
  toDateInput,
  withSeconds,
  type LanguageField,
  type SimpleField,
} from './model';
import {
  copyName,
  getControl,
  loadLanguages,
  readPageLanguages,
  readStamp,
  useNativeOptions,
  type Link,
  type NativeForm,
} from './native';
import styles from './page.module.scss';

export type CardProps = { form: HTMLFormElement; native: NativeForm };

export const Stamp = ({ stamp }: { stamp: Link | null }) =>
  stamp && (
    <a className={styles.stamp} href={stamp.href} target="_blank" rel="noreferrer" title="Open the change log">
      {stamp.text}
    </a>
  );

type TextFieldProps = CardProps & { name: string; label: string; counter?: boolean; children?: ReactNode };

const TextField = ({ form, native, name, label, counter, children }: TextFieldProps) => {
  const atFocus = useRef('');
  if (!(name in native.values)) return null;
  const value = native.values[name];
  return (
    <div>
      <label className={base.inputField}>
        <span className={clsx(base.fieldLabel, native.changed.includes(name) && styles.edited)}>{label}</span>
        <input
          type="text"
          value={value}
          disabled={getControl(form, name)?.disabled}
          onFocus={() => (atFocus.current = value)}
          onChange={event => native.change(name, event.target.value)}
          onBlur={() => atFocus.current !== value && native.commit(name)}
        />
      </label>
      <div className={styles.under}>
        <Stamp stamp={readStamp(form, name)} />
        {counter && value && <span className={base.counter}>{[...value].length} characters</span>}
        {children}
      </div>
    </div>
  );
};

type SelectFieldProps = CardProps & { name: SimpleField; multi?: boolean; placeholder?: string };

const SelectField = ({ form, native, name, multi, placeholder = 'None' }: SelectFieldProps) => {
  const options = useNativeOptions(form, name);
  if (!(name in native.values)) return null;
  const value = native.values[name];
  return (
    <Picker
      label={native.changed.includes(name) ? `${SIMPLE_FIELDS[name]} (edited)` : SIMPLE_FIELDS[name]}
      field
      multi={multi}
      placeholder={placeholder}
      disabled={getControl(form, name)?.disabled}
      options={options}
      value={value ? value.split(',') : []}
      onChange={next => native.change(name, next.join(','))}
    />
  );
};

export const PageCard = ({ form, native }: CardProps) => {
  const newsletterId = native.values.newsletter_template_id;
  return (
    <section className={styles.card}>
      <h2>Page</h2>
      <TextField form={form} native={native} name="name" label={SIMPLE_FIELDS.name}>
        <button
          type="button"
          className={clsx(base.textButton, styles.copyName)}
          title="Copies the name to the menu title, the alias and the description"
          onClick={() => {
            copyName();
            native.sync();
          }}
        >
          Copy to title, alias, description
        </button>
      </TextField>
      <div>
        <SelectField form={form} native={native} name="newsletter_template_id" />
        {newsletterId && (
          <a
            className={styles.stamp}
            href={`${config.paths.newsEmail}?id=${encodeURIComponent(newsletterId)}`}
            target="_blank"
            rel="noreferrer"
          >
            Open newsletter {newsletterId}
          </a>
        )}
      </div>
    </section>
  );
};

const MOMENTS = [
  { label: 'Active from', date: 'activate_from_date', time: 'activate_from_time' },
  { label: 'Active until', date: 'deactivate_from_date', time: 'deactivate_from_time' },
] as const;

export const ScheduleCard = ({ form, native }: CardProps) => (
  <section className={styles.card}>
    <h2>Schedule and shops</h2>
    {MOMENTS.filter(({ date }) => date in native.values).map(({ label, date, time }) => (
      <fieldset key={date} className={styles.moment}>
        <legend className={base.fieldLabel}>
          <span className={clsx([date, time].some(name => native.changed.includes(name)) && styles.edited)}>
            {label}
          </span>
        </legend>
        <input
          type="date"
          aria-label={`${label}: date`}
          value={toDateInput(native.values[date])}
          onChange={event => {
            native.change(date, event.target.value);
            native.commit(date);
          }}
        />
        <input
          type="time"
          step="1"
          aria-label={`${label}: time`}
          value={native.values[time] ?? ''}
          onChange={event => {
            native.change(time, withSeconds(event.target.value));
            native.commit(time);
          }}
        />
        <Stamp stamp={readStamp(form, date)} />
      </fieldset>
    ))}
    <div>
      <SelectField form={form} native={native} name="shops[]" multi />
      <Stamp stamp={readStamp(form, 'shops[]')} />
    </div>
  </section>
);

/** Keywords and pop-up info are left out on purpose: the team does not use them. */
const SHOWN: readonly LanguageField[] = ['title_menu', 'alias', 'title', 'description'];
const COUNTED: readonly LanguageField[] = ['title', 'description'];

export const LanguageCard = ({ form, native, language }: CardProps & { language: string }) => (
  <section className={styles.card}>
    <h2>
      Texts <span className={base.muted}>{language}</span>
    </h2>
    {SHOWN.map(field => (
      <TextField
        key={field}
        form={form}
        native={native}
        name={fieldName(field, language)}
        label={LANGUAGE_FIELDS[field]}
        counter={COUNTED.includes(field)}
      />
    ))}
  </section>
);

/** Which languages the page shows. The choice is only read again after a reload, as on the classic page. */
export const LanguageStrip = ({ disabled }: { disabled: boolean }) => {
  const [languages] = useState(readPageLanguages);
  const [picked, setPicked] = useState(() => languages.filter(item => item.picked).map(item => item.value));
  if (languages.length < 2) return null;
  const isChanged = languages.some(item => item.picked !== picked.includes(item.value));
  return (
    <div className={styles.strip} role="group" aria-label="Languages on this page">
      <span className={base.muted}>Languages</span>
      {languages.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={picked.includes(value)}
          onClick={() =>
            setPicked(current =>
              current.includes(value) ? current.filter(other => other !== value) : [...current, value],
            )
          }
        >
          {label}
        </button>
      ))}
      {isChanged && (
        <button
          type="button"
          className={base.button}
          disabled={disabled || picked.length === 0}
          title={disabled ? 'Save your changes first: the page is loaded again' : undefined}
          onClick={() => loadLanguages(picked)}
        >
          Load these languages
        </button>
      )}
    </div>
  );
};

export const describeChanges = (names: readonly string[], editors: readonly string[]) =>
  [...names.map(labelOf), ...editors.map(name => name.replace(/^html\[(.*)\]$/, 'HTML code ($1)'))].join(', ');
