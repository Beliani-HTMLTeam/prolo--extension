import { html } from '@codemirror/lang-html';
import CodeMirror from '@uiw/react-codemirror';
import clsx from 'clsx';
import type { Variant } from '@/popup-preview/overlay';
import { VARIANTS } from '@/popup-preview/overlay';
import styles from '../App.module.scss';

const LABELS: Record<Variant, string> = {
  html: 'Not registered',
  html_customer: 'Customers',
  html_corner: 'Corner',
  html_corner_customer: 'Corner customers',
};

const extensions = [html()];

interface Props {
  code: Record<Variant, string>;
  active: Variant;
  onSelect: (v: Variant) => void;
  onChange: (v: Variant, value: string) => void;
}

export function Editor({ code, active, onSelect, onChange }: Props) {
  return (
    <div className={styles.editor}>
      <div className={styles.tabs} role="tablist">
        {VARIANTS.map(v => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={v === active}
            className={clsx(styles.tab, v === active && styles.tabActive)}
            onClick={() => onSelect(v)}
          >
            {LABELS[v]}
            {!code[v] && <span className={styles.empty}> (empty)</span>}
          </button>
        ))}
      </div>
      <CodeMirror
        className={styles.code}
        value={code[active]}
        height="100%"
        extensions={extensions}
        basicSetup={{ foldGutter: true, highlightActiveLine: true }}
        onChange={value => onChange(active, value)}
      />
    </div>
  );
}
