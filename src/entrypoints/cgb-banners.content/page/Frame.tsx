import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './page.module.scss';

/** Text that waits for a pause while somebody types. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function useWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver>(undefined);
  const ref = useCallback((element: T | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.current.observe(element);
  }, []);
  return [ref, width] as const;
}

type FrameProps = { html: string; width: number; shownWidth: number; title: string };

/**
 * A banner in a window of `width` pixels, so that its own media queries apply, scaled down to `shownWidth`.
 * The sandbox has no scripts; `allow-same-origin` is for the height and for files that are not uploaded yet.
 */
export const Frame = ({ html, width, shownWidth, title }: FrameProps) => {
  const [seen, setSeen] = useState(false);
  const [height, setHeight] = useState(0);
  const observer = useRef<ResizeObserver>(undefined);
  const source = useSettled(html, 250);
  const scale = Math.min(1, shownWidth / width);

  // frames below the screen load when they come near it
  const root = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const near = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        near.disconnect();
        setSeen(true);
      },
      { rootMargin: '400px' },
    );
    near.observe(element);
    return () => near.disconnect();
  }, []);

  useEffect(() => () => observer.current?.disconnect(), []);

  const measure = (frame: HTMLIFrameElement) => {
    const body = frame.contentDocument?.body;
    observer.current?.disconnect();
    if (!body) return;
    const update = () => setHeight(Math.ceil(body.getBoundingClientRect().height));
    observer.current = new ResizeObserver(update);
    observer.current.observe(body);
    update();
  };

  return (
    <div
      ref={root}
      className={styles.frame}
      style={{ width: Math.round(width * scale), height: Math.max(24, Math.round(height * scale)) }}
    >
      {seen && (
        <iframe
          title={title}
          sandbox="allow-same-origin"
          tabIndex={-1}
          srcDoc={source}
          style={{ width, height: Math.max(height, 24), transform: `scale(${scale})` }}
          onLoad={event => measure(event.currentTarget)}
        />
      )}
    </div>
  );
};
