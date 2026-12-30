declare const minifiedHTML: ((html: string) => string) | undefined;
declare const minifiedCSS: ((html: string) => string) | undefined;

/**
 * Lets the isolated content scripts use the minifier of the newsletter page, which only exists in the page's own world.
 * Counterpart: `minifyBody` in `news_email.content/page/native.ts`.
 */
export function initMinifyBridge() {
  window.addEventListener('prolo:minify-body', event => {
    const { detail } = event as CustomEvent<unknown>;
    if (typeof detail !== 'string') return;
    if (typeof minifiedHTML !== 'function' || typeof minifiedCSS !== 'function') return;
    try {
      const result = minifiedHTML(minifiedCSS(detail));
      window.dispatchEvent(new CustomEvent('prolo:minify-body:result', { detail: result }));
    } catch (error) {
      console.warn('[prolo] body not minified', error);
    }
  });
}
