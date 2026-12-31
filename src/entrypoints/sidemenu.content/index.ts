import { EXTRA_LINKS, FALLBACK_CATEGORY_ID, MENU_CATEGORIES, REPLACED_LINKS } from './categories';
import './style.scss';

const COLLAPSED_KEY = 'leftSideMenuCollapsed';
const COLLAPSED_BODY_CLASS = 'left-menu-collapsed';
const MOBILE_WIDTH = 700;
const DEBUG_OUTPUT = /^(string\(\d+\) "[\w.-]+"|Finish: [\d.]+(E-?\d+)?)$/i;

export default defineContentScript({
  matches: ['*://*.prologistics.info/*'],
  main() {
    const sideMenu = document.querySelector<HTMLElement>('.leftSideMenu');
    if (!sideMenu || sideMenu.classList.contains('psm')) return;

    removeDebugOutput(sideMenu);
    buildMenu(sideMenu);
    setupCollapse(sideMenu);
  },
});

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked or full: the menu still works, it only forgets its state
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, label: string) {
  const node = el('button', className);
  node.type = 'button';
  node.title = label;
  node.setAttribute('aria-label', label);
  return node;
}

const linkLabel = (link: HTMLAnchorElement) => (link.textContent ?? '').replace(/\s+/g, ' ').trim();

const isAllowed = (link: HTMLAnchorElement) => link.style.pointerEvents !== 'none';

function removeDebugOutput(sideMenu: HTMLElement) {
  const layoutTable = sideMenu.closest('table');
  if (layoutTable?.parentElement !== document.body) return;
  for (const node of Array.from(document.body.childNodes)) {
    if (node === layoutTable) break;
    if (node.nodeType !== Node.TEXT_NODE || !DEBUG_OUTPUT.test(node.textContent?.trim() ?? '')) continue;
    if (node.nextSibling instanceof HTMLBRElement) node.nextSibling.remove();
    node.remove();
  }
}

function buildMenu(sideMenu: HTMLElement) {
  const nativeInner = sideMenu.querySelector<HTMLElement>('.leftMenuInner') ?? sideMenu;
  const timesheet = nativeInner.querySelector<HTMLElement>('.timesheet_wrapper');
  const company = nativeInner.querySelector<HTMLElement>('#company_id');
  const links = Array.from(nativeInner.querySelectorAll('a')).filter(link => !timesheet?.contains(link));

  const inner = el('div', 'leftMenuInner psm-inner');
  const stash = el('div', 'psm-stash');
  stash.hidden = true;

  const takeLink = (matches: (link: HTMLAnchorElement) => boolean) => {
    const index = links.findIndex(matches);
    return index === -1 ? undefined : links.splice(index, 1)[0];
  };
  const logout = takeLink(link => link.pathname === '/logout.php');
  const changePassword = takeLink(link => link.pathname === '/loginchpw.php');

  for (const { label, href } of EXTRA_LINKS) {
    if (links.some(link => link.pathname === href)) continue;
    const link = el('a', '', label);
    link.href = href;
    links.push(link);
  }

  const replaced = replaceLinks(links);
  const { nav, filter } = buildCategories(
    links.filter(link => isAllowed(link) && !replaced.has(link)),
    replaced,
  );
  stash.append(...links.filter(link => !isAllowed(link) || replaced.has(link)));
  if (changePassword && !isAllowed(changePassword)) stash.append(changePassword);

  const header = el('header', 'psm-header');
  header.append(buildProfile(logout, changePassword && isAllowed(changePassword) ? changePassword : undefined));
  if (timesheet) header.append(timesheet);
  if (company) header.append(buildCompanyField(company));
  header.append(filter);
  inner.append(header, nav);

  const leftovers = [...nativeInner.childNodes, ...sideMenu.childNodes].filter(node => node !== nativeInner);
  for (const node of new Set(leftovers)) {
    const hasText = !!node.textContent?.trim();
    const isContent =
      node instanceof HTMLElement
        ? !node.matches('script, style, br, input[type="hidden"]') &&
          (hasText || !!node.querySelector('input, button, select, img'))
        : node.nodeType === Node.TEXT_NODE && hasText;
    (isContent ? nav : stash).append(node);
  }
  inner.append(stash);

  sideMenu.replaceChildren(inner);
  sideMenu.classList.add('psm');
}

/** Renames the new pages and returns which link stands for each old one. */
function replaceLinks(links: HTMLAnchorElement[]) {
  const replaced = new Map<HTMLAnchorElement, HTMLAnchorElement>();
  for (const { label, oldPath, newPath } of REPLACED_LINKS) {
    const newLink = links.find(link => trimPath(link.pathname) === newPath);
    if (!newLink || !isAllowed(newLink)) continue;
    newLink.textContent = label;
    for (const link of links) if (trimPath(link.pathname) === oldPath) replaced.set(link, newLink);
  }
  return replaced;
}

function buildProfile(logout: HTMLAnchorElement | undefined, changePassword: HTMLAnchorElement | undefined) {
  const profile = el('div', 'psm-profile');
  const name = (logout && linkLabel(logout).replace(/^logout\s*/i, '')) || 'Prologistics';
  const nameLabel = el('span', 'psm-name', name);
  nameLabel.title = name;
  profile.append(nameLabel);

  if (changePassword) profile.append(changePassword);
  if (logout) {
    logout.textContent = 'Logout';
    logout.title = 'Log out of Prologistics';
    profile.append(logout);
  }
  return profile;
}

function buildCompanyField(company: HTMLElement) {
  for (const node of Array.from(company.parentNode?.childNodes ?? [])) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.replace(':', '').trim() === 'Company') node.remove();
  }
  const label = el('label', 'psm-company', 'Company');
  label.append(company);
  return label;
}

const trimPath = (path: string) => path.replace(/\/+$/, '');

function pathScore(linkPath: string, currentPath: string): number {
  if (linkPath === currentPath) return 3000;
  if (linkPath.startsWith('/react/') && currentPath.startsWith(`${linkPath}/`)) return 1000 + linkPath.length * 10;
  if (linkPath === currentPath.replace(/\.php$/, 's.php')) return 500;
  return 0;
}

function matchScore(link: HTMLAnchorElement): number {
  if (link.origin !== location.origin) return 0;

  const linkPath = trimPath(link.pathname);
  const score = linkPath ? pathScore(linkPath, trimPath(location.pathname)) : 0;
  if (score === 0) return 0;

  const current = new URLSearchParams(location.search);
  const params = Array.from(new URLSearchParams(link.search)).filter(([, value]) => value !== '');
  const paramsMatch = params.every(([key, value]) => current.get(key) === value);
  return paramsMatch ? score + 1 + params.length : score;
}

function findCurrentLink(links: HTMLAnchorElement[]) {
  let best: HTMLAnchorElement | undefined;
  let bestScore = 0;
  for (const link of links) {
    const score = matchScore(link);
    if (score > bestScore) {
      best = link;
      bestScore = score;
    }
  }
  return best;
}

function buildCategories(links: HTMLAnchorElement[], replaced: ReadonlyMap<HTMLAnchorElement, HTMLAnchorElement>) {
  const nav = el('nav', 'psm-nav');
  nav.setAttribute('aria-label', 'Admin menu');
  const filter = el('input', 'psm-filter');
  filter.type = 'search';
  filter.placeholder = 'Filter menu…';
  filter.setAttribute('aria-label', 'Filter menu');
  filter.autocomplete = 'off';

  const linksByLabel = new Map<string, HTMLAnchorElement[]>();
  for (const link of links) {
    const label = linkLabel(link).toLowerCase();
    linksByLabel.set(label, [...(linksByLabel.get(label) ?? []), link]);
  }
  const takeLinks = (label: string) => {
    const key = label.toLowerCase();
    const found = linksByLabel.get(key) ?? [];
    linksByLabel.delete(key);
    return found;
  };

  const categories = MENU_CATEGORIES.map(({ id, title, groups }) => ({
    id,
    title,
    groups: groups.map(group => ({ title: group.title, links: group.links.flatMap(takeLinks) })),
  }));
  const unknownLinks = Array.from(linksByLabel.values()).flat();
  categories.find(({ id }) => id === FALLBACK_CATEGORY_ID)?.groups.push({ title: 'More', links: unknownLinks });

  // the pages of an old link (a single newsletter) belong to the new one
  const bestLink = findCurrentLink([...links, ...replaced.keys()]);
  const currentLink = bestLink && (replaced.get(bestLink) ?? bestLink);
  currentLink?.setAttribute('aria-current', 'page');

  const sections = categories
    .map(category => ({ ...category, groups: category.groups.filter(group => group.links.length > 0) }))
    .filter(category => category.groups.length > 0)
    .map(({ title, groups }) => {
      const section = el('details', 'psm-category');
      const summary = el('summary', 'psm-category-title', title);
      const list = el('div', 'psm-links');
      section.append(summary, list);

      const entries = groups.map(group => {
        const heading = group.title && groups.length > 1 ? el('div', 'psm-group-title', group.title) : undefined;
        if (heading) list.append(heading);
        list.append(...group.links);
        return {
          heading,
          links: group.links.map(link => ({
            link,
            text: `${title} ${group.title ?? ''} ${linkLabel(link)}`.toLowerCase(),
          })),
        };
      });

      let isOpen = groups.some(group => group.links.some(link => link === currentLink));
      section.open = isOpen;

      summary.addEventListener('click', () => {
        if (filter.value.trim()) return;
        isOpen = !section.open;
      });

      const applyFilter = (words: string[]) => {
        let total = 0;
        for (const { heading, links } of entries) {
          let matches = 0;
          for (const { link, text } of links) {
            const visible = words.every(word => text.includes(word));
            link.classList.toggle('psm-filtered', !visible);
            if (visible) matches++;
          }
          if (heading) heading.hidden = matches === 0;
          total += matches;
        }
        section.hidden = total === 0;
        section.open = words.length > 0 || isOpen;
        return total;
      };

      return { section, applyFilter };
    });

  const empty = el('p', 'psm-empty', 'No matching links');
  empty.hidden = true;
  nav.append(...sections.map(({ section }) => section), empty);

  const runFilter = () => {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    const total = sections.reduce((sum, { applyFilter }) => sum + applyFilter(words), 0);
    empty.hidden = total > 0;
  };
  filter.addEventListener('input', runFilter);
  filter.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      filter.value = '';
      runFilter();
    } else if (event.key === 'Enter') {
      event.preventDefault();
    }
  });

  return { nav, filter };
}

function setupCollapse(sideMenu: HTMLElement) {
  const hideButton = button('psm-toggle psm-hide', 'Hide menu');
  const showButton = button('psm-toggle psm-show', 'Show menu');
  sideMenu.querySelector('.psm-inner')?.append(hideButton);
  document.body.append(showButton);

  const showCollapsed = () => {
    sideMenu.classList.add('psm-hidden');
    showButton.hidden = false;
    document.body.classList.add(COLLAPSED_BODY_CLASS);
  };

  const isMobile = window.innerWidth < MOBILE_WIDTH;
  if (isMobile || readStorage(COLLAPSED_KEY) === '1') {
    sideMenu.classList.add('psm-collapsed');
    showCollapsed();
  } else {
    showButton.hidden = true;
    document.body.classList.remove(COLLAPSED_BODY_CLASS);
  }

  hideButton.addEventListener('click', async () => {
    writeStorage(COLLAPSED_KEY, '1');
    sideMenu.classList.add('psm-animated', 'psm-collapsed');
    await Promise.allSettled(sideMenu.getAnimations().map(animation => animation.finished));
    showCollapsed();
    showButton.focus({ preventScroll: true });
  });
  showButton.addEventListener('click', () => {
    writeStorage(COLLAPSED_KEY, '0');
    showButton.hidden = true;
    document.body.classList.remove(COLLAPSED_BODY_CLASS);
    sideMenu.classList.add('psm-animated');
    sideMenu.classList.remove('psm-hidden');
    sideMenu.getBoundingClientRect();
    sideMenu.classList.remove('psm-collapsed');
    hideButton.focus({ preventScroll: true });
  });
}
