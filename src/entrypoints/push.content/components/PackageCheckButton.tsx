import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import styles from '../push.module.scss';
import {
  checkTodayPackages,
  EXPECTED_PUSH_DOMAINS,
  summarizePackages,
  type NotificationLogRow,
} from '../helpers/packageCheck';

const ALL_USERS = '';
const USER_FILTER_STORAGE_KEY = 'pushPackageCheck.user';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const list = (items: string[]) => (items.length ? items.map(escapeHtml).join(', ') : '—');

// last chosen user is only a convenience - storage can be blocked, so never let it break the check
const loadUserFilter = (): string => {
  try {
    return localStorage.getItem(USER_FILTER_STORAGE_KEY) ?? ALL_USERS;
  } catch {
    return ALL_USERS;
  }
};

const saveUserFilter = (user: string) => {
  try {
    localStorage.setItem(USER_FILTER_STORAGE_KEY, user);
  } catch {
    /* ignore */
  }
};

const filterByUser = (rows: NotificationLogRow[], user: string) =>
  user === ALL_USERS ? rows : rows.filter(row => row.User === user);

const buildTitle = (date: string, rows: NotificationLogRow[]) => {
  const { total, missing, duplicates } = summarizePackages(rows);
  const ok = missing.length === 0 && duplicates.length === 0;
  return `${ok ? '✅' : '⚠️'} Packages ${date}: ${total} / ${EXPECTED_PUSH_DOMAINS.length}`;
};

const buildResultsHtml = (rows: NotificationLogRow[]) => {
  const { missing, duplicates, shopCounts } = summarizePackages(rows);

  // group packages by send time (HH:MM) -> domains sent at that time
  const domainsByTime = new Map<string, string[]>();
  rows.forEach(row => {
    const time = row.Date.slice(11, 16) || '—';
    const domains = domainsByTime.get(time) ?? [];
    domains.push(row.Shop.toLowerCase());
    domainsByTime.set(time, domains);
  });

  const details = [...domainsByTime.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, domains]) => {
      const domainList = [...domains]
        .sort((a, b) => a.localeCompare(b))
        .map(domain =>
          (shopCounts[domain] || 0) >= 2
            ? `<span style="color:#c00;font-weight:600">${escapeHtml(domain)}</span>`
            : escapeHtml(domain),
        )
        .join(', ');
      return `<tr>
        <td style="text-align:left;vertical-align:top;padding:3px 10px;font-weight:600;white-space:nowrap">${escapeHtml(time)} (${domains.length})</td>
        <td style="text-align:left;padding:3px 10px">${domainList}</td>
      </tr>`;
    })
    .join('');

  return `
    <div><b>Missing (${missing.length}):</b> ${list(missing)}</div>
    <div><b>Double (${duplicates.length}):</b> ${list(duplicates)}</div>
    ${details ? `<table style="margin:10px auto 0;font-size:13px">${details}</table>` : ''}`;
};

export const PackageCheckButton = () => {
  const handleClick = () => {
    const { date, loaded, rows, users } = checkTodayPackages();

    const stored = loadUserFilter();
    const initialUser = users.includes(stored) ? stored : ALL_USERS;

    const logToConsole = (user: string) => {
      const filtered = filterByUser(rows, user);
      const { missing, duplicates, shopCounts } = summarizePackages(filtered);
      const userLabel = user === ALL_USERS ? 'all users' : user;
      console.log(
        `Push notification log | ${date} | ${userLabel} | ${filtered.length} matching rows out of ${loaded} loaded`,
      );
      console.table(filtered);
      console.log(`missing (${missing.length}):`, missing);
      console.log(`double packages (${duplicates.length}):`, duplicates);
      console.log('details:', shopCounts);
    };

    logToConsole(initialUser);

    const options = [
      `<option value="${ALL_USERS}">All users (${rows.length})</option>`,
      ...users.map(user => {
        const count = rows.filter(row => row.User === user).length;
        const selected = user === initialUser ? ' selected' : '';
        return `<option value="${escapeHtml(user)}"${selected}>${escapeHtml(user)} (${count})</option>`;
      }),
    ].join('');

    void Swal.fire({
      title: buildTitle(date, filterByUser(rows, initialUser)),
      width: 720,
      html: `
        <div style="text-align:left;font-size:14px;line-height:1.5">
          <label style="display:block;margin-bottom:8px">
            <b>User:</b>
            <select id="push-package-check-user" style="margin-left:6px;padding:2px 4px;font-size:14px">${options}</select>
          </label>
          <div id="push-package-check-results">${buildResultsHtml(filterByUser(rows, initialUser))}</div>
        </div>`,
      showCloseButton: true,
      showConfirmButton: false,
      didOpen: popup => {
        const container = Swal.getContainer();
        if (container) container.style.zIndex = '2137421';

        const select = popup.querySelector<HTMLSelectElement>('#push-package-check-user');
        const results = popup.querySelector<HTMLElement>('#push-package-check-results');
        select?.addEventListener('change', () => {
          const user = select.value;
          const filtered = filterByUser(rows, user);
          saveUserFilter(user);
          if (results) results.innerHTML = buildResultsHtml(filtered);
          const title = Swal.getTitle();
          if (title) title.textContent = buildTitle(date, filtered);
          logToConsole(user);
        });
      },
    });
  };

  return (
    <button onClick={handleClick} className={styles.packageCheckButton}>
      Check packages
    </button>
  );
};
