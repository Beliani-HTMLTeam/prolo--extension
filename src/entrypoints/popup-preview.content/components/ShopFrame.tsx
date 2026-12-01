import type { FrameRole } from '@/popup-preview/protocol';
import type { FrameStatus } from '../useShopFrames';
import styles from '../App.module.scss';

export const FRAME_SIZE: Record<FrameRole, { width: number; height: number }> = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
};

const STATUS_LABEL: Record<FrameStatus, string> = {
  idle: 'press Fire',
  loading: 'loading shop…',
  ready: 'waiting for popup…',
  shown: 'popup shown',
  error: 'error',
};

interface Props {
  role: FrameRole;
  scale: number;
  status: FrameStatus;
  frameRef: (el: HTMLIFrameElement | null) => void;
  /** shown instead of the status, e.g. why the shop shows nothing here */
  note?: string;
}

export function ShopFrame({ role, scale, status, frameRef, note }: Props) {
  const { width, height } = FRAME_SIZE[role];
  return (
    <figure className={styles.frame}>
      <figcaption>
        {role} {width}×{height}{' '}
        {note ? (
          <span className={styles.status_idle}>{note}</span>
        ) : (
          <span className={styles[`status_${status}`]}>{STATUS_LABEL[status]}</span>
        )}
      </figcaption>
      <div className={styles.frameBox} style={{ width: width * scale, height: height * scale }}>
        <iframe
          ref={frameRef}
          name={`pp-frame-${role}`}
          title={`${role} preview`}
          style={{ width, height, transform: `scale(${scale})` }}
        />
      </div>
    </figure>
  );
}
