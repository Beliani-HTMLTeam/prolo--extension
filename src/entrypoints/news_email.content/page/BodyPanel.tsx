import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { html } from '@codemirror/lang-html';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { getForeignShops, getPasteProblem, getShopDomain, type Link } from './model';
import styles from './page.module.scss';

const VIEWS = [
  { value: 'preview', label: 'Preview', icon: 'mdi:eye-outline' },
  { value: 'split', label: 'Split', icon: 'mdi:view-split-vertical' },
  { value: 'code', label: 'Code', icon: 'mdi:code-tags' },
] as const;
type View = (typeof VIEWS)[number]['value'];
type Device = 'desktop' | 'mobile';

const extensions = [html(), EditorView.lineWrapping];
// a saved body is minified to a few lines: marking the active one would paint all of it
const setup = { highlightActiveLine: false, highlightActiveLineGutter: false };
const numberFormat = new Intl.NumberFormat('en-GB');

/** The parsed document is inert: no scripts run and no images load. */
const parse = (body: string) => new DOMParser().parseFromString(body, 'text/html');
const hrefsOf = (doc: Document) => Array.from(doc.querySelectorAll('a[href]'), link => link.getAttribute('href') ?? '');

function useDelayed<T>(value: T, ms: number): T {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return delayed;
}

/** Links of the preview open in a new tab. */
const withBase = (body: string) =>
  /<head[^>]*>/i.test(body)
    ? body.replace(/<head[^>]*>/i, head => `${head}<base target="_blank">`)
    : `<base target="_blank">${body}`;

/** The newsletter as it is; its scripts never run (no `allow-scripts`). */
const Preview = ({ body, device }: { body: string; device: Device }) => {
  const scroll = useRef(0);
  return (
    <div className={styles.stage}>
      <iframe
        className={clsx(styles.frame, device === 'mobile' && styles.frameMobile)}
        title="Newsletter preview"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={withBase(body)}
        onLoad={event => {
          // an edit reloads the frame: stay where the user was
          const view = event.currentTarget.contentWindow;
          view?.scrollTo(0, scroll.current);
          view?.addEventListener('scroll', () => (scroll.current = view.scrollY), { passive: true });
        }}
      />
    </div>
  );
};

type BodyPanelProps = {
  body: string;
  saved: boolean;
  seller: string;
  stamp: Link | null;
  saving: boolean;
  onChange: (body: string) => void;
  onPaste: (body: string) => void;
};

export const BodyPanel = ({ body, saved, seller, stamp, saving, onChange, onPaste }: BodyPanelProps) => {
  const [view, setView] = useStored<View>('newsEmail.view', 'preview');
  const [device, setDevice] = useStored<Device>('newsEmail.device', 'desktop');
  const shown = useDelayed(body, 400);

  const domain = getShopDomain(seller);
  const summary = useMemo(() => {
    const doc = parse(shown);
    const hrefs = hrefsOf(doc);
    return { images: doc.images.length, links: hrefs.length, foreign: getForeignShops(hrefs, domain) };
  }, [shown, domain]);

  const paste = async () => {
    let content: string;
    try {
      content = await navigator.clipboard.readText();
    } catch {
      toast.error('The clipboard could not be read. Allow it for this site and try again.');
      return;
    }
    const doc = parse(content);
    // the logo link of the template tells the market, else the first link
    const marked = doc.querySelectorAll('.newsletterRecommendationHeaderLink')[1] ?? doc.querySelector('a[href]');
    const problem = getPasteProblem(content, marked?.getAttribute('href') ?? null, seller);
    if (problem) toast.error(problem);
    else onPaste(content);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      toast.success('Body copied');
    } catch {
      toast.error('The body could not be copied.');
    }
  };

  const openInTab = () => {
    const url = URL.createObjectURL(new Blob([withBase(body)], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <section className={styles.card} aria-label="Body">
      <div className={styles.toolbar}>
        <h2>Body</h2>
        <div className={base.segments} role="group" aria-label="Body view">
          {VIEWS.map(({ value, label, icon }) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>
              <Icon icon={icon} width="14" height="14" /> {label}
            </button>
          ))}
        </div>
        {view !== 'code' && (
          <div className={base.segments} role="group" aria-label="Preview width">
            <button type="button" aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>
              <Icon icon="mdi:monitor" width="14" height="14" /> Desktop
            </button>
            <button type="button" aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>
              <Icon icon="mdi:cellphone" width="14" height="14" /> Mobile
            </button>
          </div>
        )}
        <span className={styles.grow} />
        <button type="button" className={base.iconButton} title="Copy the body" onClick={() => void copy()}>
          <Icon icon="mdi:content-copy" width="15" height="15" />
          <span className={base.srOnly}>Copy the body</span>
        </button>
        <button type="button" className={base.iconButton} title="Open the preview in a new tab" onClick={openInTab}>
          <Icon icon="mdi:open-in-new" width="15" height="15" />
          <span className={base.srOnly}>Open the preview in a new tab</span>
        </button>
        <button type="button" className={base.primaryButton} disabled={saving} onClick={() => void paste()}>
          <Icon icon="mdi:clipboard-arrow-down-outline" width="15" height="15" /> Paste and save
        </button>
      </div>

      {summary.foreign.length > 0 && (
        <p className={base.notice} role="status">
          Links lead to another shop: {summary.foreign.join(', ')}. This newsletter is for “.{domain}”.
        </p>
      )}

      <div className={clsx(styles.workspace, view === 'split' && styles.workspaceSplit)}>
        {view !== 'preview' && (
          <CodeMirror
            className={styles.code}
            value={body}
            height="100%"
            extensions={extensions}
            basicSetup={setup}
            aria-label="Body code"
            onChange={onChange}
          />
        )}
        {view !== 'code' &&
          (shown.trim() ? (
            <Preview body={shown} device={device} />
          ) : (
            <p className={styles.nothing}>The body is empty. Paste the newsletter HTML to fill it.</p>
          ))}
      </div>

      <p className={base.muted}>
        {numberFormat.format(Math.ceil(body.length / 1024))} KB · {summary.images} images · {summary.links} links
        {!saved && ' · not saved'}
        {stamp && (
          <>
            {' · '}
            <a href={stamp.href} target="_blank" rel="noreferrer" title="Open the change log">
              {stamp.text}
            </a>
          </>
        )}
      </p>
    </section>
  );
};
