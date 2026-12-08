import { createRoot } from 'react-dom/client';
import { CopyButton } from './CopyButton';
import App from './dashboard/App';

export default defineContentScript({
  matches: [`*://*.prologistics.info/*saved_details.php*`],
  main() {
    mountDashboard();
    initCopyButtons();
  },
});

/** Products dashboard (replaces the old "Download products" button). */
function mountDashboard() {
  if (document.getElementById('prolo-products-dashboard-root')) return;
  if (!document.querySelector("tr[id^='row-']")) return;

  const container = document.createElement('div');
  container.id = 'prolo-products-dashboard-root';
  document.body.appendChild(container);
  createRoot(container).render(<App />);
}

function initCopyButtons() {
  const rows = Array.from(document.querySelectorAll('tr')).filter(tr => tr.cells.length > 2);

  rows.forEach(row => {
    const saCell = row.cells[2];
    if (!saCell) return;

    const link = saCell.querySelector('a');
    if (!link || saCell.querySelector('.prolo-copy-react-root')) return;

    const valToCopy = link.innerText.trim();

    const container = document.createElement('span');
    container.className = 'prolo-copy-react-root';
    saCell.appendChild(container);

    createRoot(container).render(<CopyButton textToCopy={valToCopy} />);
  });
}
