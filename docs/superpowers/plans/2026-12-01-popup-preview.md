# Popup Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A jsfiddle-like page in prolo--extension: popup code on the left, the real dev/prod Beliani shop on the
right (desktop + mobile frames) showing that popup through the shop's own JS, live as you type.

**Architecture:** Extension page `popup-preview.html` (React) hosts the editor and two iframes of the shop. A MAIN
world content script on Beliani shops, active only inside those frames, rewrites the `js_backend_shop.php`
`collect_blocks` response so the shop shows the editor's code, and takes live updates over `postMessage`. Overlays
load from Prolo (prod / prolodev) with the user's session.

**Tech Stack:** WXT 0.21, React 19, TypeScript, Sass modules, Bun (`bun test`, `bun run compile`).

**Spec:** `docs/superpowers/specs/2026-12-01-popup-preview-design.md`

## Global Constraints

- Work on a branch `feat/popup-preview` off `dev`; never push without the user's OK.
- v1 target: overlays from `https://prolodev.prologistics.info/shop_front_overlay.php`, frames on
  `https://www.dev.beliani.net/`. Prod (`www.prologistics.info` → `www.beliani.<tld>`) = same code, other base URL.
- Read-only towards Prolo: never submit the overlay form.
- No new manifest permissions at all (all `beliani.*` hosts already required; spike: `cookies` not needed).
- The shim does nothing unless the page is a frame of the preview page (marker present and `window.top !== window`).
- Shop cookies used: `off_mobile` (`0` mobile, `1` desktop), `shop_lang`, `shop_show_overlay`,
  `newsletter_user_subscribed`.
- Gate: `bun run compile` and `bun test` pass after every task.

## Review Focus

- Overlay with empty variants (174 has empty `html_corner*`): corner tabs show empty, firing corner shows nothing,
  no crash. → test in Task 2.
- Code with `<script>` that uses `$`: must run in the frame like on the shop (jQuery `.html()` runs inline scripts).
  → manual check in Task 6 with overlay 174 customer variant (its script).
- Not logged in to prolodev / basic auth missing on dev shop: clear message, not a blank frame. → test in Task 2
  (login page HTML → error), manual check in Task 6.
- Normal browsing on beliani.* with the extension installed is unchanged (shim inactive). → test in Task 4.
- Editor update before the frame is ready: last code wins, no lost update. → test in Task 4 (queued payload).

---

### Task 1: Spike — feasibility gate (throwaway, no tests)

**Files:** scratch only, on a throwaway branch `spike/popup-preview`; nothing merged.

- [ ] **Step 1:** Minimal unlisted page with one iframe `https://www.dev.beliani.net/#pp-frame=desktop` and a MAIN
  world content script on `*://*.beliani.net/*` that logs every `XMLHttpRequest`/`fetch` to `/js_backend_shop.php`
  (method, body, response keys). Run `bun run dev`.
- [ ] **Step 2:** Check and write down:
  1. frame loads with session cookies (`PHPSESSID`, `shop_lang` sent — DevTools Network);
  2. no bot-protection block (`/7dgiuakb/init.js`);
  3. which API `SendToJsBackend` uses (XHR / fetch) and that the patch is installed before it runs;
  4. with `browser.cookies.set off_mobile=0` → load frame A, then `off_mobile=1` → frame B: A mobile bundle, B
     desktop bundle, both alive together;
  5. dev shop basic auth inside the frame, and how the dev shop chooses shop + language (path / cookie / param).
- [ ] **Step 3:** Report results to the user. Any of 1, 2, 5 failing → stop; the fallback (real tabs + side panel)
  gets its own plan. All pass → continue with Task 2 and record the answers to 3 and 5 in the spec.

### Task 2: Overlay record parser

**Files:**
- Create: `src/popup-preview/overlay.ts`
- Create: `src/popup-preview/overlay.test.ts`
- Create: `src/popup-preview/fixtures/overlay-174.html` (saved Prolo page, trimmed; overlay 174,
  shop 1, `lang[]=german`)

**Interfaces:**
- Produces:

```ts
export type Variant = 'html' | 'html_customer' | 'html_corner' | 'html_corner_customer';
export type Showplace = 'center' | 'bottomright' | 'centralcorner';
export interface OverlayRecord {
  id: string; shopId: string; name: string;
  type: 'subscription' | 'general';
  delaySeconds: number;            // delay × unit (sec/min/h)
  showplace: Showplace;
  cornerPauseSeconds: number;      // pause_centralcorner
  languages: string[];             // options of lang[] without __all__/__none__
  html: Record<string, Record<Variant, string>>; // by language
}
export type ProloEnv = 'prod' | 'dev';
export function overlayUrl(env: ProloEnv, id: string, shopId: string, lang?: string): string;
export function parseOverlayPage(html: string): OverlayRecord;   // throws OverlayParseError
export class OverlayParseError extends Error {}
export function findPlaceholders(code: string): string[];        // unique [[…]] tokens, in order
```

- [ ] **Step 1: Write failing tests** `overlay.test.ts`:
  - `overlayUrl('dev','174','1','german')` === `https://prolodev.prologistics.info/shop_front_overlay.php?id=174&shop_id=1&lang[]=german&edit=Get`;
    `'prod'` → `https://www.prologistics.info/…`.
  - fixture → `name` `'2024.05 Subscribe Pop Up Mobile'`, `type` `'subscription'`, `delaySeconds` 120,
    `showplace` `'center'`, `cornerPauseSeconds` 180, `languages` `['german','french','italian','english']`,
    `html.german.html` starts with `'<style>'` and contains `'Newsletter abonnieren'`,
    `html.german.html_customer` contains `'Du bist schon angemeldet'`, `html.german.html_corner` === `''`.
  - HTML-entity decoding: textarea text `&lt;div&gt;&amp;` → `<div>&`.
  - Prolo login page (no `Edit overlay #` title) → throws `OverlayParseError` with message containing
    `'not logged in'`.
  - `findPlaceholders('<b>[[a]]</b>[[b]][[a]]')` → `['[[a]]','[[b]]']`.
- [ ] **Step 2:** `bun test src/popup-preview/overlay.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement with regexes in the style of `src/background/proloPagePreview.ts`
  (`inputValue`, `selectedOptions`, `decodeEntities` — import `decodeEntities` from `@/background/linkPreview`;
  move `inputValue`/`selectedOptions` into a shared `src/lib/htmlForm.ts` if reused, otherwise copy). Checked radio
  = `<input … name="overlay_position" … checked>`. Textareas: `<textarea name="html[<lang>]">…</textarea>`.
- [ ] **Step 4:** Run the test → PASS; `bun run compile` → no errors.
- [ ] **Step 5:** Commit `feat(popup-preview): overlay record parser`.

> **Revised after the spike (2026-12-01)** — see the spec's "Spike result". The editor lives on the shop origin
> (content script), not on an extension page; no new permissions; shared code in `src/popup-preview/`.

### Task 3: collect_blocks rewriter + preview URL helpers

**Files:**
- Create: `src/popup-preview/rewrite.ts`, `src/popup-preview/rewrite.test.ts`
- Create: `src/popup-preview/urls.ts`, `src/popup-preview/urls.test.ts`

**Interfaces:**
- Consumes: `Showplace`, `ProloEnv` (Task 2).
- Produces:

```ts
// rewrite.ts
export interface PreviewPayload {
  type: 'subscription' | 'general';
  showplace: Showplace;
  main: string;               // variant html
  customer: string;           // html_customer
  corner: string;             // html_corner
  cornerDelaySeconds: number;
}
export function isOverlayRequest(url: string, data: unknown): boolean; // fn === 'collect_blocks' && functions has 'show_front_overlay'
export function rewriteCollectBlocks<T>(response: T, p: PreviewPayload): T; // modified copy; non-object → as is
// urls.ts
export function langPath(lang: string): string;                     // german 'de/', french 'fr/', italian 'it/', english 'en/', else ''
export function shopBaseUrl(env: ProloEnv, shopId: string): string; // dev 'https://www.dev.beliani.net/'; prod 'https://www.beliani.<tld>/' (SHOP_ID_TO_CODE, UK → co.uk)
export function previewUrl(base: string, q: PreviewQuery): string;  // `${base}${langPath(lang)}#popup-preview&env=…&id=…&shop=…&lang=…`
export function parsePreviewHash(hash: string): PreviewQuery | null;
export interface PreviewQuery { env: ProloEnv; id: string; shopId: string; lang: string }
```

- [ ] **Step 1: Write failing tests:**
  - `isOverlayRequest('/js_backend_shop.php', { fn: 'collect_blocks', functions: ['alerttext', 'show_front_overlay'] })`
    → true; without `show_front_overlay` → false; `fn: 'add_offer_reminder'` → false; string data → false.
  - `rewriteCollectBlocks({ res: { ajax_prices: 1, show_front_overlay_general: 'x' } }, subscriptionPayload)` →
    `res.show_front_overlay_subscription` = main, `…_subscription_delay` 0, `…_subscription_showplace` = showplace,
    `…_subscription_corner` = corner, `…_subscription_corner_delay` = cornerDelaySeconds,
    `show_front_overlay_html_customer` = customer; `show_front_overlay_general*` gone; `ajax_prices` kept; input not
    mutated. Type `general` → same under `general`. Empty `corner` → no `…_corner` keys; empty `customer` → no
    `show_front_overlay_html_customer`. `'text'` → `'text'`.
  - `langPath('german')` `'de/'`, `langPath('polish')` `''`; `shopBaseUrl('prod','12')` `'https://www.beliani.pl/'`,
    `('prod','2')` `'https://www.beliani.co.uk/'`, `('dev','1')` `'https://www.dev.beliani.net/'`;
    `parsePreviewHash(new URL(previewUrl(base, q)).hash)` equals `q`; `parsePreviewHash('#foo')` → null;
    `parsePreviewHash('#popup-preview')` → null.
- [ ] **Step 2:** `bun test src/popup-preview` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `bun test src/popup-preview` PASS, `bun run compile` clean.
- [ ] **Step 5:** Commit `feat(popup-preview): response rewriter, preview urls`.

### Task 4: Frame shim + message protocol

**Files:**
- Create: `src/popup-preview/protocol.ts`, `src/popup-preview/shim.ts`, `src/popup-preview/shim.test.ts`
- Create: `src/entrypoints/popup-preview-frame.content.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces:

```ts
// protocol.ts
export type FrameRole = 'desktop' | 'mobile';
export const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
export type ToFrame =
  | { src: 'pp'; kind: 'payload'; payload: PreviewPayload; customer: boolean }
  | { src: 'pp'; kind: 'update'; html: string }
  | { src: 'pp'; kind: 'fireCorner' };
export type FromFrame =
  | { src: 'pp'; kind: 'ready'; role: FrameRole }
  | { src: 'pp'; kind: 'shown'; role: FrameRole }
  | { src: 'pp'; kind: 'error'; role: FrameRole; message: string };
// shim.ts
export function frameRole(hash: string, windowName: string, isFramed: boolean): FrameRole | null;
export function createPayloadGate<T>(): { set(v: T): void; wait(): Promise<T> };
export function installShim(win: Window, role: FrameRole): void;
```

- [ ] **Step 1: Write failing tests** `shim.test.ts`: `frameRole('#pp-frame=mobile','',true)` `'mobile'`;
  `frameRole('','pp-frame-desktop',true)` `'desktop'`; `frameRole('#pp-frame=mobile','',false)` null;
  `frameRole('#pp-frame=x','',true)` null; `frameRole('','',true)` null. Gate: `wait()` before `set()` resolves with
  the later value; after two `set()` a new `wait()` gets the last.
- [ ] **Step 2:** `bun test src/popup-preview/shim.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Content script: `world: 'MAIN'`, `runAt: 'document_start'`, `allFrames: true`, matches
  the beliani entries of `LINK_PREVIEW_DOMAINS` as `*://*.<domain>/*`; role null → return. `installShim` (all
  verified in the spike):
  - `win.name = 'pp-frame-' + role`; mobile → `Navigator.prototype` getters `userAgent` = `MOBILE_UA`, `platform`
    `'iPhone'`, `maxTouchPoints` 5, `userAgentData` undefined; `pagehide` → `off_mobile` cookie `0`/`1` for the
    role.
  - post `ready` to the parent; on `payload`: delete `shop_show_overlay`, set/remove `newsletter_user_subscribed=1`
    per `customer`, `gate.set(payload)`.
  - trap `window.SendToJsBackend` (`defineProperty` get/set): `isOverlayRequest` calls wrap `cb` →
    `cb(rewriteCollectBlocks(res, await gate.wait()))`.
  - `readystatechange` `interactive`: create missing `#front_overlay_subscription` / `#front_overlay_general`
    (`<div id=… data-delay="" data-position="" data-cdelay="">` appended to `body`).
  - accept messages only from `win.parent` with `origin === location.origin`; `update` → `jQuery(el).html(html)` on
    the container with content; `fireCorner` → `jQuery(document).trigger('show_corner_subscription_popup')`;
    MutationObserver on the containers → `shown`.
- [ ] **Step 4:** Tests PASS, `bun run compile` clean.
- [ ] **Step 5:** Commit `feat(popup-preview): frame shim`.

### Task 5: Editor on the shop origin + Prolo loader

**Files:**
- Create: `src/background/popupPreview.ts`; modify `src/background/messageRouter.ts` (action
  `popupPreview:loadOverlay`)
- Create: `src/popup-preview/state.ts`, `src/popup-preview/state.test.ts`
- Create: `src/entrypoints/popup-preview.content/index.tsx`, `App.tsx`, `App.module.scss`,
  `components/Editor.tsx`, `components/Settings.tsx`, `components/ShopFrame.tsx`, `components/Placeholders.tsx`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:

```ts
// background/popupPreview.ts
export type LoadOverlayResult = { ok: true; record: OverlayRecord } | { ok: false; error: string };
export async function handleLoadOverlay(msg: { env: ProloEnv; id: string; shopId: string; lang?: string }): Promise<LoadOverlayResult>;
// state.ts
export interface PreviewState {
  env: ProloEnv; overlayId: string; shopId: string; lang: string;
  record: OverlayRecord | null;
  code: Record<Variant, string>;
  activeVariant: Variant; showplace: Showplace; customer: boolean;
}
export function emptyState(q?: Partial<PreviewState>): PreviewState;
export function fromRecord(s: PreviewState, r: OverlayRecord, lang: string): PreviewState;
export function toPayload(s: PreviewState): PreviewPayload;
```

- [ ] **Step 1: Write failing tests** `state.test.ts`: `toPayload` → `type` = `record.type` (no record
  `'subscription'`), `main` = `code.html`, `customer` = `code.html_customer`, `corner` = `code.html_corner`,
  `cornerDelaySeconds` = `record.cornerPauseSeconds` (no record 180), `showplace` from state; `fromRecord` copies
  `r.html[lang]` into `code` and `r.showplace`; lang missing in `r.html` → first of `r.languages`.
- [ ] **Step 2:** `bun test src/popup-preview/state.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
  - `handleLoadOverlay`: `fetch(overlayUrl(...), { credentials: 'include' })` + `parseOverlayPage`; without `lang`
    fetch once without it to read `languages`, then again with the first; `OverlayParseError` → `{ ok: false,
    error: 'Not logged in to Prolo <dev|prod>' }`; HTTP error → `HTTP <status>`.
  - `popup-preview.content`: isolated world, `runAt: 'document_start'`, top frame only, same matches as the shim;
    active when `location.hash` starts with `#popup-preview`. `window.stop()`, replace `documentElement` with empty
    `<head>`/`<body>`, mount React (`cssInjectionMode: 'ui'` + `createShadowRootUi`, or plain root with
    `cssInjectionMode: 'manifest'` — the shop CSS is gone either way).
  - Layout: settings bar (env, overlay id, shop id, language, showplace, guest/customer, "Load from Prolo", "Fire",
    "Fire corner"); left editor (CodeMirror 6 `@uiw/react-codemirror` + `@codemirror/lang-html`, tab per
    `Variant`); right mobile frame 390×844 and desktop frame 1440×900 scaled to the free width.
  - Frames: `${location.origin}/${langPath(lang)}#pp-frame=<role>`; order: `off_mobile=0` → mobile until `ready` →
    `off_mobile=1` → desktop; on `ready` post `payload`.
  - Edits: debounce 300 ms → `update` to both frames, save state to `storage.local` key `popupPreview`. "Fire" reloads
    both frames in order (needed after showplace / variant / customer change).
  - `Placeholders`: `findPlaceholders` over all variants, label "not replaced in preview".
  - Error banner for `{ ok: false }` and frame `error`.
- [ ] **Step 4:** Tests PASS, `bun run compile` clean, `bun run build` OK.
- [ ] **Step 5:** Commit `feat(popup-preview): editor on shop origin, Prolo loader`.

### Task 6: Entry points + end-to-end check

**Files:**
- Create: `src/entrypoints/shop_front_overlay.content/index.ts`
- Modify: `src/entrypoints/popup/Popup.tsx` (link "Popup preview" → `https://www.dev.beliani.net/#popup-preview`)
- Modify: `CLAUDE.md` (entrypoint table: `popup-preview.content`, `popup-preview-frame.content`,
  `shop_front_overlay.content`; shared code `src/popup-preview/`)

- [ ] **Step 1:** Content script on `*://*.prologistics.info/shop_front_overlay.php*`: button "Preview on shop" next to
  `Update`, opens `previewUrl(shopBaseUrl(env, shop_id), { env, id, shopId, lang })` in a new tab; env from host
  (`prolodev.` → dev); lang = selected `lang[]` option, else the first `html[…]` textarea's language.
- [ ] **Step 2:** Toolbar popup link.
- [ ] **Step 3:** `bun run compile`, `bun test` all pass; `bun run build` OK.
- [ ] **Step 4: Manual end-to-end** (user's Chrome, extension reloaded), prolodev overlay 174 / shop 1 / german:
  editor opens with the code; mobile frame mobile layout, desktop frame desktop; popup in both within ~2 s; typing
  changes both without reload; customer variant shows its text, its inline script runs; × closes, "Fire" brings it
  back; `[[subscribe_with_partners]]` listed; logged out of prolodev → clear error.
- [ ] **Step 5:** Commit `feat(popup-preview): entry buttons`; hand over to the user.

