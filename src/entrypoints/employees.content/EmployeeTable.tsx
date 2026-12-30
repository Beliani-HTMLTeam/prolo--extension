import { memo, useMemo, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { formatDay } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import type { View } from './filters';
import { useGrowing } from './hooks';
import {
  formatDateTime,
  formatEnd,
  getAbsence,
  type Education,
  type Employee,
  type Permissions,
  type Person,
  type Sort,
  type SortKey,
} from './model';
import { employeeUrl, PersonCell } from './PersonCell';
import styles from './employees.module.scss';

export type RowActions = {
  onMonitored: (employee: Employee, monitored: boolean) => void;
  onInactive: (employee: Employee, inactive: boolean) => void;
  onEducations: (employee: Employee) => void;
  onCopyEmail: (email: string) => void;
};

type Column = {
  id: string;
  label: string;
  sort?: SortKey;
  className?: string;
  render: (employee: Employee, person: Person | undefined, busy: boolean) => ReactNode;
};

type EmployeeTableProps = {
  view: Exclude<View, 'vac'>;
  employees: readonly Employee[];
  people: ReadonlyMap<string, Person> | null;
  permissions: Permissions;
  educations: readonly Education[];
  busy: ReadonlySet<number>;
  sort: Sort;
  /** Changes with the filters: the list starts at its top again. */
  listKey: string;
  today: string;
  onSort: (key: SortKey) => void;
  /** Must not change between renders: thousands of rows depend on it. */
  actions: RowActions;
};

export const EmployeeTable = ({
  view,
  employees,
  people,
  permissions,
  educations,
  busy,
  sort,
  listKey,
  today,
  onSort,
  actions,
}: EmployeeTableProps) => {
  const columns = useMemo(
    () => getColumns({ view, permissions, educations, today, actions }),
    [view, permissions, educations, today, actions],
  );
  const { limit, endRef } = useGrowing(employees.length, `${listKey}|${sort.key}|${sort.descending}`);

  return (
    <>
      <div className={clsx(base.tableWrap, styles.tableWrap, permissions.export && styles.wideTable)}>
        <table className={clsx(base.table, shared.table, styles.table)}>
          <thead>
            <tr>
              {columns.map(({ id, label, sort: key, className }) => (
                <SortableHead key={id} label={label} sortKey={key} sort={sort} className={className} onSort={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.slice(0, limit).map(employee => (
              <Row
                key={employee.id}
                employee={employee}
                person={people?.get(employee.username)}
                columns={columns}
                busy={busy.has(employee.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div ref={endRef} />
    </>
  );
};

type SortableHeadProps = {
  label: string;
  sortKey?: SortKey;
  sort: Sort;
  className?: string;
  onSort: (key: SortKey) => void;
};

export const SortableHead = ({ label, sortKey, sort, className, onSort }: SortableHeadProps) => {
  const isSorted = sort.key === sortKey;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={isSorted ? (sort.descending ? 'descending' : 'ascending') : undefined}
    >
      {sortKey ? (
        <button type="button" className={shared.sortButton} onClick={() => onSort(sortKey)}>
          {label}
          <Icon
            icon={isSorted && sort.descending ? 'mdi:arrow-down' : 'mdi:arrow-up'}
            width="13"
            height="13"
            className={clsx(!isSorted && base.invisible)}
          />
        </button>
      ) : (
        label
      )}
    </th>
  );
};

type RowProps = {
  employee: Employee;
  person: Person | undefined;
  columns: readonly Column[];
  busy: boolean;
};

const Row = memo(({ employee, person, columns, busy }: RowProps) => (
  <tr aria-busy={busy}>
    {columns.map(({ id, className, render }) => (
      <td key={id} className={className}>
        {render(employee, person, busy)}
      </td>
    ))}
  </tr>
));
Row.displayName = 'Row';

type ColumnContext = Pick<EmployeeTableProps, 'view' | 'permissions' | 'educations' | 'today' | 'actions'>;

function getColumns({ view, permissions, educations, today, actions }: ColumnContext): Column[] {
  const only = (condition: boolean, ...columns: Column[]) => (condition ? columns : []);
  return [
    {
      id: 'id',
      label: 'ID',
      sort: 'id',
      className: base.cellId,
      render: ({ id }) => <a href={employeeUrl(id)}>{id}</a>,
    },
    {
      id: 'name',
      label: 'Employee',
      sort: 'name',
      className: styles.cellPerson,
      render: (employee, person) => <PersonCell employee={employee} person={person} />,
    },
    {
      id: 'department',
      label: 'Department',
      sort: 'department',
      render: ({ department, abbreviation }) => (
        <>
          {department}
          {abbreviation && <div className={base.muted}>{abbreviation}</div>}
        </>
      ),
    },
    { id: 'position', label: 'Position', sort: 'position', render: ({ position }) => position },
    ...only(permissions.seeAllCompanies, {
      id: 'company',
      label: 'Main company',
      sort: 'company',
      render: ({ mainCompany }) => mainCompany,
    }),
    ...only(
      view === 'default',
      {
        id: 'status',
        label: 'Status',
        sort: 'status',
        className: styles.cellStatus,
        render: (employee, person) => <Status employee={employee} person={person} />,
      },
      {
        id: 'lastLogout',
        label: 'Last logout',
        sort: 'lastLogout',
        className: base.cellDate,
        render: ({ lastLogout }) => <span title={lastLogout}>{formatDateTime(lastLogout, today)}</span>,
      },
      { id: 'languages', label: 'Languages', render: ({ languages }) => languages.join(', ') },
      {
        id: 'phone',
        label: 'Phone',
        sort: 'phone',
        className: styles.cellPhone,
        render: employee => <Phones employee={employee} />,
      },
      {
        id: 'contact',
        label: 'Email and Teams',
        className: styles.cellContact,
        render: employee => (
          <Contacts employee={employee} shown={permissions.admin} onCopyEmail={actions.onCopyEmail} />
        ),
      },
      ...only(
        permissions.export,
        {
          id: 'start',
          label: 'Start',
          sort: 'start',
          className: base.cellDate,
          render: ({ startDate }) => formatDay(startDate, true),
        },
        {
          id: 'end',
          label: 'End',
          sort: 'end',
          className: base.cellDate,
          render: ({ endDate }) => formatDay(endDate, true),
        },
      ),
    ),
    ...only(view === 'educ', {
      id: 'educations',
      label: 'Educations',
      className: styles.cellEducations,
      render: employee => (
        <Educations
          employee={employee}
          educations={educations}
          onEdit={permissions.changeEducation ? () => actions.onEducations(employee) : undefined}
        />
      ),
    }),
    ...only(
      view === 'timestamp',
      {
        id: 'files',
        label: 'Time stamp files',
        render: ({ files }) =>
          files.map((file, index) => (
            <div key={index} className={styles.file} tabIndex={file.signature ? 0 : undefined}>
              {file.name}
              {file.signature && <img src={file.signature} alt="Signature" loading="lazy" />}
            </div>
          )),
      },
      { id: 'end', label: 'End of employment', sort: 'end', className: base.cellDate, render: formatEnd },
    ),
    {
      id: 'monitored',
      label: 'Monitoring',
      sort: 'monitored',
      render: (employee, _person, busy) => (
        <input
          type="checkbox"
          aria-label={`Monitoring of ${employee.name}`}
          disabled={busy}
          checked={employee.monitored}
          onChange={event => actions.onMonitored(employee, event.target.checked)}
        />
      ),
    },
    ...only(permissions.seeAllEmployees, {
      id: 'actions',
      label: 'Activity',
      render: (employee, _person, busy) => (
        <>
          <button
            type="button"
            className={clsx(base.textButton, base.rowAction, styles.activity)}
            disabled={busy}
            onClick={() => actions.onInactive(employee, !employee.inactive)}
          >
            {employee.inactive ? 'Make active' : 'Make inactive'}
          </button>
          <a
            className={clsx(base.muted, styles.log)}
            href={`/change_log.php?table_name=employee&tableid=${employee.id}&field_name=inactive`}
            target="_blank"
            rel="noreferrer"
          >
            Log
          </a>
        </>
      ),
    }),
  ];
}

const Status = ({ employee, person }: { employee: Employee; person: Person | undefined }) => {
  const { status, color, online, place } = employee;
  if (!status) return null;
  const absence = person && getAbsence(person);
  return (
    <>
      <span className={styles.status}>
        <span className={base.dot} style={{ background: color }} />
        {/* the longer text only when it is about the same absence */}
        {absence?.startsWith(status) ? absence : status}
      </span>
      {[online, place].filter(Boolean).map(note => (
        <div key={note} className={base.muted}>
          {note}
        </div>
      ))}
    </>
  );
};

const Phones = ({ employee }: { employee: Employee }) => (
  <>
    {employee.phoneInternal && <div title="Internal">{employee.phoneInternal}</div>}
    {(
      [
        ['Private', employee.phonePrivate],
        ['DE', employee.phoneDe],
        ['CH', employee.phoneCh],
        ['Home', employee.phoneHome],
      ] as const
    ).map(
      ([label, number]) =>
        number && (
          <div key={label} className={styles.phone}>
            <span className={base.muted}>{label}</span> <a href={`tel:${number.replace(/[^\d+]/g, '')}`}>{number}</a>
          </div>
        ),
    )}
  </>
);

type ContactsProps = { employee: Employee; shown: boolean; onCopyEmail: (email: string) => void };

/** Emails stay covered until asked for, except for admins, as on the native page. */
const Contacts = ({ employee, shown, onCopyEmail }: ContactsProps) => (
  <>
    {employee.email && (
      <Email label="Work" email={employee.email} person={employee.name} shown={shown} onCopy={onCopyEmail} />
    )}
    {employee.userEmail && employee.userEmail !== employee.email && (
      <Email label="User" email={employee.userEmail} person={employee.name} shown={shown} onCopy={onCopyEmail} />
    )}
    {employee.teams && (
      <div className={styles.contact}>
        <span className={base.muted}>Teams</span>
        <a href={`skype:${employee.teams}`}>{employee.teams}</a>
      </div>
    )}
  </>
);

type EmailProps = { label: string; email: string; person: string; shown: boolean; onCopy: (email: string) => void };

const Email = ({ label, email, person, shown, onCopy }: EmailProps) => {
  const [opened, setOpened] = useState(false);
  const kind = label === 'Work' ? 'email' : 'user email';
  return (
    <div className={styles.contact}>
      <span className={base.muted}>{label}</span>
      {shown || opened ? (
        <a href={`mailto:${email}`}>{email}</a>
      ) : (
        <button
          type="button"
          className={shared.cellButton}
          aria-label={`Show ${kind} of ${person}`}
          onClick={() => setOpened(true)}
        >
          Show email
        </button>
      )}
      <button
        type="button"
        className={clsx(base.iconButton, styles.copy)}
        title="Copy. More copied emails are collected in one list."
        aria-label={`Copy ${kind} of ${person}`}
        onClick={() => onCopy(email)}
      >
        <Icon icon="mdi:content-copy" width="13" height="13" />
      </button>
    </div>
  );
};

type EducationsProps = { employee: Employee; educations: readonly Education[]; onEdit?: () => void };

const Educations = ({ employee, educations, onEdit }: EducationsProps) => {
  const passed = educations.filter(({ id }) => employee.educations[id]?.checked);
  return (
    <div className={styles.educations}>
      {passed.map(({ id, name }) => (
        <span key={id} className={styles.education}>
          {name} <span>{formatDay(employee.educations[id].date, true)}</span>
        </span>
      ))}
      {passed.length === 0 && <span className={base.muted}>None</span>}
      {onEdit && (
        <button
          type="button"
          className={base.iconButton}
          title="Change educations"
          aria-label={`Change educations of ${employee.name}`}
          onClick={onEdit}
        >
          <Icon icon="mdi:pencil-outline" width="14" height="14" />
        </button>
      )}
    </div>
  );
};
