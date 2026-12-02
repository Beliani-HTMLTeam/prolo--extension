import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import styles from '../push.module.scss';
import { checkTodayPackages, EXPECTED_PUSH_DOMAINS } from '../helpers/packageCheck';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const list = (items: string[]) => (items.length ? items.map(escapeHtml).join(', ') : '—');

export const PackageCheckButton = () => {
  const handleClick = () => {
    const { date, total, missing, duplicates, shopCounts } = checkTodayPackages();
    const ok = missing.length === 0 && duplicates.length === 0;

    console.log(`all packages: ${total}`);
    console.log(`missing (${missing.length}):`, missing);
    console.log(`double packages (${duplicates.length}):`, duplicates);
    console.log('details:', shopCounts);

    const details = Object.entries(shopCounts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([shop, count]) => {
        const flag = count >= 2 ? ' style="color:#c00;font-weight:600"' : '';
        return `<tr${flag}><td style="text-align:left;padding:1px 8px">${escapeHtml(shop)}</td><td style="padding:1px 8px">${count}</td></tr>`;
      })
      .join('');

    void Swal.fire({
      icon: ok ? 'success' : 'warning',
      title: `Packages ${date}: ${total} / ${EXPECTED_PUSH_DOMAINS.length}`,
      html: `
        <div style="text-align:left;font-size:14px;line-height:1.5">
          <div><b>Missing (${missing.length}):</b> ${list(missing)}</div>
          <div><b>Double (${duplicates.length}):</b> ${list(duplicates)}</div>
          ${details ? `<table style="margin:10px auto 0;font-size:13px">${details}</table>` : ''}
        </div>`,
      timer: 5000,
      timerProgressBar: true,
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
