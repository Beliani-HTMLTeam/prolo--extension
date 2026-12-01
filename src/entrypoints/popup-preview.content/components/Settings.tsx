import type { ProloEnv, Showplace } from '@/popup-preview/overlay';
import type { PreviewState } from '@/popup-preview/state';
import styles from '../App.module.scss';

interface Props {
  state: PreviewState;
  loading: boolean;
  onChange: (patch: Partial<PreviewState>) => void;
  onLoad: () => void;
  onFire: () => void;
  onFireCorner: () => void;
}

const SHOWPLACES: { value: Showplace; label: string }[] = [
  { value: 'center', label: 'Central' },
  { value: 'bottomright', label: 'Bottom right corner' },
  { value: 'centralcorner', label: 'Central + corner' },
];

export function Settings({ state, loading, onChange, onLoad, onFire, onFireCorner }: Props) {
  const languages = state.record?.languages.length ? state.record.languages : [state.lang];
  return (
    <div className={styles.settings}>
      <strong className={styles.brand}>Popup preview</strong>
      <label>
        Prolo
        <select value={state.env} onChange={e => onChange({ env: e.target.value as ProloEnv })}>
          <option value="dev">dev</option>
          <option value="prod">prod</option>
        </select>
      </label>
      <label>
        Overlay #
        <input
          className={styles.short}
          value={state.overlayId}
          inputMode="numeric"
          onChange={e => onChange({ overlayId: e.target.value.trim() })}
        />
      </label>
      <label>
        Shop id
        <input
          className={styles.short}
          value={state.shopId}
          inputMode="numeric"
          onChange={e => onChange({ shopId: e.target.value.trim() })}
        />
      </label>
      <label>
        Language
        <select value={state.lang} onChange={e => onChange({ lang: e.target.value })}>
          {languages.map(l => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <button type="button" onClick={onLoad} disabled={loading || !state.overlayId}>
        {loading ? 'Loading…' : 'Load from Prolo'}
      </button>
      <span className={styles.sep} />
      <label>
        Show
        <select value={state.showplace} onChange={e => onChange({ showplace: e.target.value as Showplace })}>
          {SHOWPLACES.map(s => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.check}>
        <input type="checkbox" checked={state.customer} onChange={e => onChange({ customer: e.target.checked })} />
        subscribed customer
      </label>
      <button type="button" className={styles.primary} onClick={onFire}>
        Fire
      </button>
      <button
        type="button"
        onClick={onFireCorner}
        disabled={
          state.showplace !== 'centralcorner' ||
          !(state.customer ? state.code.html_corner_customer : state.code.html_corner).trim()
        }
        title="Central + corner overlays only, with corner code"
      >
        Fire corner
      </button>
    </div>
  );
}
