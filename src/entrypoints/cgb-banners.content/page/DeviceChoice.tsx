import base from '@/entrypoints/issue_list.content/list.module.scss';
import { DEVICES, type Device } from './model';

export type Shown = Device | 'both';
const LABELS: Record<Shown, string> = { desktop: 'Desktop', mobile: 'Mobile', both: 'Both' };

export const devicesOf = (shown: Shown): readonly Device[] => (shown === 'both' ? DEVICES : [shown]);

type DeviceChoiceProps = { label: string; value: Shown; onChange: (value: Shown) => void };

export const DeviceChoice = ({ label, value, onChange }: DeviceChoiceProps) => (
  <div className={base.segments} role="group" aria-label={label}>
    {(Object.keys(LABELS) as Shown[]).map(item => (
      <button key={item} type="button" aria-pressed={value === item} onClick={() => onChange(item)}>
        {LABELS[item]}
      </button>
    ))}
  </div>
);
