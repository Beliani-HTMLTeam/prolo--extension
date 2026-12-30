import { newsletterUrl } from './api';
import type { FamilyMember } from './model';
import { getSlug } from '../utils/dom';
import styles from './page.module.scss';

export const marketCode = ({ seller, lang }: FamilyMember) =>
  (getSlug(seller, lang) ?? (seller.replace(/^Beliani\s*/i, '') || seller)).toUpperCase();

/** The same newsletter in the other markets, one click away. */
export const FamilyStrip = ({ family, currentId }: { family: FamilyMember[]; currentId: string }) => (
  <nav className={styles.strip} aria-label="Newsletter family">
    {family.map(member => (
      <a
        key={member.id}
        href={newsletterUrl(member.id)}
        aria-current={member.id === currentId ? 'page' : undefined}
        title={`${member.id}: ${member.seller}, ${member.lang}${member.shopContent ? '' : ', no shop content page'}`}
      >
        {marketCode(member)}
      </a>
    ))}
  </nav>
);
