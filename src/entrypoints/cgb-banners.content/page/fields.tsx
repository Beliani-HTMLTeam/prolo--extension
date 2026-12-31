import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useBanner } from './context';
import { labelOf, type Link } from './model';
import { isDisabled } from './native';
import styles from './page.module.scss';

export const Stamp = ({ stamp }: { stamp: Link | null | undefined }) =>
  stamp && (
    <a className={styles.stamp} href={stamp.href} target="_blank" rel="noreferrer" title="Open the change log">
      {stamp.text}
    </a>
  );

const Label = ({ name, children }: { name: string; children: ReactNode }) => {
  const { native } = useBanner();
  return <span className={clsx(base.fieldLabel, native.changed.includes(name) && styles.edited)}>{children}</span>;
};

type FieldProps = { name: string; label?: string };

/** What every text field does: the change is reported once the field is left. */
function useText(name: string) {
  const { form, native, saving } = useBanner();
  const atFocus = useRef('');
  const value = native.values[name] ?? '';
  return {
    value,
    disabled: saving || isDisabled(form, name),
    onFocus: () => void (atFocus.current = value),
    onChange: (event: { target: { value: string } }) => native.change(name, event.target.value),
    onBlur: () => {
      if (atFocus.current !== value) native.commit(name);
    },
  };
}

export const TextField = ({ name, label = labelOf(name) }: FieldProps) => {
  const { native } = useBanner();
  const text = useText(name);
  if (!(name in native.values)) return null;
  return (
    <label className={base.inputField}>
      <Label name={name}>{label}</Label>
      <input type="text" {...text} />
    </label>
  );
};

type AreaFieldProps = FieldProps & { rows: number; code?: boolean };

export const AreaField = ({ name, label = labelOf(name), rows, code }: AreaFieldProps) => {
  const { native, page } = useBanner();
  const text = useText(name);
  if (!(name in native.values)) return null;
  return (
    <div>
      <label className={base.inputField}>
        <Label name={name}>{label}</Label>
        <textarea rows={rows} spellCheck={false} className={clsx(styles.area, code && styles.code)} {...text} />
      </label>
      <Stamp stamp={page.stamps[name]} />
    </div>
  );
};

const HEX = /^#[\da-f]{6}$/i;

/**
 * Once loaded, a script of the native page wraps every colour input of the document and adds a text field to it. Ours
 * comes after that: a plain sample stands in for it until then.
 */
function useNativeColorsDone(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onLoad = () => (timer = setTimeout(() => setDone(true), 500));
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });
    return () => {
      window.removeEventListener('load', onLoad);
      clearTimeout(timer);
    };
  }, []);
  return done;
}

/** A colour as a sample and as text: the page also takes names, short hex and nothing. */
export const ColorField = ({ name, label = labelOf(name) }: FieldProps) => {
  const { native, saving } = useBanner();
  const text = useText(name);
  const hasPicker = useNativeColorsDone();
  if (!(name in native.values)) return null;
  const sample = HEX.test(text.value) ? text.value : '#000000';
  return (
    <div>
      <Label name={name}>{label}</Label>
      <div className={styles.color}>
        {hasPicker ? (
          <input
            type="color"
            aria-label={`${label}: pick a colour`}
            value={sample}
            disabled={saving}
            onChange={event => native.change(name, event.target.value)}
          />
        ) : (
          <span className={styles.sample} style={{ background: sample }} />
        )}
        <input type="text" aria-label={label} placeholder="None" {...text} />
      </div>
    </div>
  );
};
