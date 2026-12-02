import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import styles from '../push.module.scss';
import { checkTodayPackages, EXPECTED_PUSH_DOMAINS } from '../helpers/packageCheck';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const list = (items: string[]) => (items.length ? items.map(escapeHtml).join(', ') : '—');

export const PackageCheckButton = () => {
  const handleClick = () => {
    const { date, total, loaded, rows, missing, duplicates, shopCounts } = checkTodayPackages();
    const ok = missing.length === 0 && duplicates.length === 0;

    console.log(`Push notification log | ${date} | ${total} matching rows out of ${loaded} loaded`);
    console.table(rows);
    console.log(`missing (${missing.length}):`, missing);
    console.log(`double packages (${duplicates.length}):`, duplicates);
    console.log('details:', shopCounts);

    // group today's packages by send time (HH:MM) -> domains sent at that time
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

    void Swal.fire({
      icon: ok ? 'success' : 'warning',
      title: `Packages ${date}: ${total} / ${EXPECTED_PUSH_DOMAINS.length}`,
      width: 720,
      html: `
        <div style="text-align:left;font-size:14px;line-height:1.5">
          <div><b>Missing (${missing.length}):</b> ${list(missing)}</div>
          <div><b>Double (${duplicates.length}):</b> ${list(duplicates)}</div>
          ${details ? `<table style="margin:10px auto 0;font-size:13px">${details}</table>` : ''}
        </div>`,
      showCloseButton: true,
      showConfirmButton: false,
      didOpen: () => {
        const container = Swal.getContainer();
        if (container) container.style.zIndex = '2137421';
      },
    });
  };

  return (
    <button onClick={handleClick} className={styles.packageCheckButton}>
      Check packages
    </button>
  );
};
