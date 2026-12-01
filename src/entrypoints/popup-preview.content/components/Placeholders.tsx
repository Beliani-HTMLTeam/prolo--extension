import type { Phrases } from '@/popup-preview/phrases';
import styles from '../App.module.scss';

interface Props {
  tokens: string[];
  phrases: Phrases;
  /** why phrases are missing (not logged in to Prolo, …) */
  note: string;
}

/** Shop phrases in the code: what the preview shows for each (Prolo → Settings → Shop Translation). */
export function Placeholders({ tokens, phrases, note }: Props) {
  if (!tokens.length) return null;
  return (
    <div className={styles.placeholders}>
      <div>Shop phrases (Settings → Shop Translation){note && ` — ${note}`}:</div>
      <ul>
        {tokens.map(t => {
          const value = phrases[t.slice(2, -2).trim()];
          return (
            <li key={t}>
              <code>{t}</code> {value === undefined ? <em>not found — shown as is</em> : <>→ {value}</>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
