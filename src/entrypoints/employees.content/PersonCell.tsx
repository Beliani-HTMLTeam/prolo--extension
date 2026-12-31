import { useEffect, useState } from 'react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { getAbsence, getInitials, getPhotoOfWidth, type Employee, type Person } from './model';
import styles from './employees.module.scss';

export const employeeUrl = (id: number) => `/employee.php?id=${id}`;
const userUrl = (username: string) => `/user.php?original_username=${encodeURIComponent(username)}`;

type AvatarProps = { employee: Employee; photo: string | undefined; compact?: boolean };

/** Photo of the employee, the initials until it is there or when it cannot be loaded. */
export const Avatar = ({ employee, photo, compact = false }: AvatarProps) => {
  const [failed, setFailed] = useState('');
  // twice the shown size: the browser makes jagged edges when it shrinks the photo of 200 px itself
  const width = compact ? 60 : 80;
  const small = photo && getPhotoOfWidth(photo, width);
  const src = small && failed !== small && failed !== photo ? small : photo;
  return (
    <span className={styles.avatar} aria-hidden="true">
      {getInitials(employee)}
      {photo && src && failed !== photo && (
        <img
          key={src}
          src={src}
          srcSet={src === small ? `${src} 1x, ${getPhotoOfWidth(photo, width * 2)} 2x` : undefined}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(src)}
        />
      )}
    </span>
  );
};

type PersonCellProps = { employee: Employee; person: Person | undefined; compact?: boolean };

export const PersonCell = ({ employee, person, compact = false }: PersonCellProps) => (
  // the hover card opens for this attribute
  <div className={styles.person} data-employee-card={employee.id}>
    <Avatar employee={employee} photo={person?.photo} compact={compact} />
    <div className={styles.personText}>
      <a className={clsx(base.title, employee.inactive && styles.inactive)} href={employeeUrl(employee.id)}>
        {employee.name}
      </a>
      {!compact && employee.username && (
        <a
          className={clsx(styles.login, employee.userInactive && styles.loginInactive)}
          href={userUrl(employee.username)}
          target="_blank"
          rel="noreferrer"
          title={employee.userInactive ? 'Inactive user' : 'User settings'}
        >
          {employee.username}
        </a>
      )}
      {!compact && employee.aliases.length > 0 && (
        <span className={base.muted} title="Alias name Beliani / STM">
          {employee.aliases.join(', ')}
        </span>
      )}
    </div>
  </div>
);

const WIDTH = 252;
/** Tallest card: photo and all lines. */
const HEIGHT = 440;
const OPEN_DELAY_MS = 120;

type Anchor = { id: number; left: number; top: number };

/** Card of the person under the mouse or focus, like the native one: large photo, department, status, supervisor. */
export const HoverCard = ({
  employees,
  people,
}: {
  employees: ReadonlyMap<number, Employee>;
  people: ReadonlyMap<string, Person> | null;
}) => {
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;
    const close = () => {
      clearTimeout(timer);
      current = null;
      setAnchor(null);
    };
    const onEnter = (event: Event) => {
      const cell = event.target instanceof Element ? event.target.closest('[data-employee-card]') : null;
      if (cell === current) return;
      if (!cell) return close();
      clearTimeout(timer);
      current = cell;
      timer = setTimeout(() => {
        const box = cell.getBoundingClientRect();
        const fitsRight = box.right + 8 + WIDTH <= window.innerWidth;
        setAnchor({
          id: Number(cell.getAttribute('data-employee-card')),
          left: fitsRight ? box.right + 8 : Math.max(8, box.left - WIDTH - 8),
          top: Math.max(8, Math.min(box.top, window.innerHeight - HEIGHT)),
        });
      }, OPEN_DELAY_MS);
    };
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('pointerover', onEnter);
    document.addEventListener('focusin', onEnter);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('scroll', close, true);
    document.documentElement.addEventListener('pointerleave', close);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', onEnter);
      document.removeEventListener('focusin', onEnter);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('scroll', close, true);
      document.documentElement.removeEventListener('pointerleave', close);
    };
  }, []);

  const employee = anchor && employees.get(anchor.id);
  if (!employee) return null;
  const person = people?.get(employee.username);
  const place = person?.place || employee.place;
  const status = (person && getAbsence(person)) || person?.status || employee.status;
  const online = person?.online || employee.online;
  const rows = [
    ['Department', employee.department || person?.department],
    ['Position', employee.position || person?.position],
    ['Status', [status, online && `(${online})`].filter(Boolean).join(' ')],
    ['Working place', place],
    ['Supervisor', person?.supervisor],
  ].filter(([, value]) => value);

  return (
    <div className={styles.card} style={{ left: anchor.left, top: anchor.top, width: WIDTH }} role="tooltip">
      {person?.photo && <CardPhoto key={person.photo} src={person.photo} />}
      <strong>{employee.name}</strong>
      {employee.inactive && <p className={base.errorText}>Inactive employee</p>}
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

const CardPhoto = ({ src }: { src: string }) => {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img src={src} alt="" decoding="async" onError={() => setFailed(true)} />;
};
