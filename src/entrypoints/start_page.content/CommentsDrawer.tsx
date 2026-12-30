import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import { CommentsView } from '@/entrypoints/issue.content/components/CommentsView';
import { issueUrl } from './IssueCard';
import { splitIssueText, type BoardIssue } from './model';
import styles from './start.module.scss';

type CommentsDrawerProps = { issue: BoardIssue; onClose: () => void };

/** The issue dashboard's chat in a side panel. */
export const CommentsDrawer = ({ issue, onClose }: CommentsDrawerProps) => {
  const panelRef = useRef<HTMLElement>(null);
  const { title } = splitIssueText(issue.issue);

  const requestClose = useCallback(() => {
    const draft = panelRef.current?.querySelector('[contenteditable]');
    const hasDraft = !!draft && (!!draft.textContent?.trim() || !!draft.querySelector('img'));
    if (hasDraft && !window.confirm('Close and discard the unsent comment?')) return;
    onClose();
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement;
    const pageTitle = document.title;
    panelRef.current?.focus();
    return () => {
      // CommentsView counts new comments in the tab title
      document.title = pageTitle;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // the mention picker handles its own Escape
      if (event.key === 'Escape' && !event.defaultPrevented) requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  return createPortal(
    <div className={styles.backdrop} onClick={event => event.target === event.currentTarget && requestClose()}>
      <aside
        ref={panelRef}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label={`Comments: ${title}`}
        tabIndex={-1}
      >
        <header className={styles.drawerHead}>
          <a href={issueUrl(issue.id)} target="_blank" rel="noreferrer" title="Open the issue">
            {title}
          </a>
          {/* CommentsView puts its sort / scroll buttons here */}
          <div id={`chat-buttons-${issue.id}`} className={styles.drawerActions} />
          <button type="button" className={styles.iconButton} onClick={requestClose} aria-label="Close comments">
            <Icon icon="mdi:close" width="18" height="18" />
          </button>
        </header>
        <div className={styles.drawerBody}>
          <CommentsView issueId={Number(issue.id)} />
        </div>
      </aside>
    </div>,
    document.body,
  );
};
