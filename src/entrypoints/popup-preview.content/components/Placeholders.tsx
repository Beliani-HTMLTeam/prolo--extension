import styles from '../App.module.scss';

export function Placeholders({ tokens }: { tokens: string[] }) {
  if (!tokens.length) return null;
  return (
    <div className={styles.placeholders}>
      Not replaced in preview (Prolo fills them on the shop):{' '}
      {tokens.map(t => (
        <code key={t}>{t}</code>
      ))}
    </div>
  );
}
