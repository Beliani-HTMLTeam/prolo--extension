import { memo, useMemo, useRef } from 'react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { formatDay } from '@/entrypoints/timestamp_filter.content/model';
import { SortableHead } from './EmployeeTable';
import { useGrowing } from './hooks';
import {
  getColorNames,
  getDayColor,
  getLegend,
  isDefaultStatus,
  isWeekend,
  type Employee,
  type Person,
  type Sort,
  type SortKey,
} from './model';
import { PersonCell } from './PersonCell';
import styles from './employees.module.scss';

const weekdayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'narrow', timeZone: 'UTC' });

type VacationCalendarProps = {
  employees: readonly Employee[];
  /** Everybody loaded, whatever the filters: names the colours while the people are not there yet. */
  all: readonly Employee[];
  days: readonly string[];
  people: ReadonlyMap<string, Person> | null;
  sort: Sort;
  listKey: string;
  today: string;
  onSort: (key: SortKey) => void;
};

/** One line per employee, one cell per day in the colour of its status. */
export const VacationCalendar = ({
  employees,
  all,
  days,
  people,
  sort,
  listKey,
  today,
  onSort,
}: VacationCalendarProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const names = useMemo(() => getColorNames([...all, ...(people?.values() ?? [])]), [all, people]);
  const legend = useMemo(() => getLegend(employees, days, names), [employees, days, names]);
  const { limit, endRef } = useGrowing(employees.length, `${listKey}|${sort.key}|${sort.descending}`, scrollRef);

  return (
    <>
      {legend.length > 0 && (
        <ul className={styles.legend} aria-label="Colours">
          {legend.map(({ color, name }) => (
            <li key={color}>
              <span className={base.swatch} style={{ background: color }} />
              {name}
            </li>
          ))}
        </ul>
      )}
      <div ref={scrollRef} className={styles.calendarWrap}>
        <table className={clsx(base.table, styles.calendar)}>
          <thead>
            <tr>
              <SortableHead
                label="Employee"
                sortKey="name"
                sort={sort}
                className={styles.calendarPerson}
                onSort={onSort}
              />
              {days.map((day, index) => (
                <th
                  key={day}
                  scope="col"
                  className={clsx(styles.day, isWeekend(day) && styles.weekend, day === today && styles.today)}
                  title={formatDay(day, true)}
                >
                  <span className={styles.month}>
                    {(index === 0 || day.endsWith('-01')) && formatDay(day).slice(-3)}
                  </span>
                  <span>{weekdayFormat.format(new Date(`${day}T00:00:00Z`))}</span>
                  <span>{Number(day.slice(-2))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.slice(0, limit).map(employee => (
              <CalendarRow
                key={employee.id}
                employee={employee}
                person={people?.get(employee.username)}
                days={days}
                names={names}
                today={today}
              />
            ))}
          </tbody>
        </table>
        <div ref={endRef} />
      </div>
    </>
  );
};

type CalendarRowProps = {
  employee: Employee;
  person: Person | undefined;
  days: readonly string[];
  names: ReadonlyMap<string, string>;
  today: string;
};

const CalendarRow = memo(({ employee, person, days, names, today }: CalendarRowProps) => (
  <tr>
    <th scope="row" className={styles.calendarPerson}>
      <PersonCell employee={employee} person={person} compact />
    </th>
    {days.map(day => {
      const color = getDayColor(employee, day);
      const name = color && (names.get(color) ?? 'Status with an unknown name');
      return (
        <td
          key={day}
          className={clsx(styles.day, isWeekend(day) && styles.weekend, day === today && styles.today)}
          title={name ? `${formatDay(day)}: ${name}` : undefined}
        >
          {color && (
            <span className={clsx(isDefaultStatus(color) && styles.defaultStatus)} style={{ background: color }}>
              <span className={base.srOnly}>{name}</span>
            </span>
          )}
        </td>
      );
    })}
  </tr>
));
CalendarRow.displayName = 'CalendarRow';
