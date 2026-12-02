# Popup Preview — design

Date: 2026-12-01. Status: approved 2026-12-01 (dev first).

## Intent

The HTML team edits shop front overlays (popups) in Prolo (`shop_front_overlay.php?id=…&shop_id=…`, prod and
prolodev). Today the only way to see a popup is to save it and wait for it on the shop. They want a jsfiddle-like
tool: paste the popup code on the left, see it on the **real** Beliani shop on the right, desktop and mobile at the
same time, updating as they type. "Real" matters: the popup uses the shop's own classes (`b-header1_medium`,
`button_primary`), fonts, jQuery and close logic, so a standalone render is wrong. Shop styles change over time; the
preview must always use the current live styles, never a stored copy.

Users: the HTML team, through prolo--extension (already installed, auto-updated). Later anyone who clones the repo.

## Workflow (decided 2026-12-01)

v1 targets **dev first**: overlays are written on prolodev (`prolodev.prologistics.info/shop_front_overlay.php`) and
previewed on the dev shop `https://www.dev.beliani.net/` (HTTP basic auth — the user logs in once in a normal tab;
the frame then reuses it). Once a popup is accepted it is entered on prod Prolo and appears on `www.beliani.<tld>`;
prod preview is the same tool with a different base URL. Default pairing: overlay loaded from prolodev → frames on
dev shop; from prod → `www.beliani.<tld>` of the overlay's shop. How the dev shop picks the shop/language (path,
cookie or param) is checked in the spike; the frame base URL stays editable either way.

## Goals

- Editor + live preview on real `www.beliani.<tld>` and `dev.beliani.net` pages, desktop and mobile side by side.
- The popup is shown by the shop's own JS (same code path as production), not by our own render.
- Load an existing overlay from Prolo (prod or prolodev) by id + shop, all four variants and the settings.
- Switch variant (guest / customer, central / corner), position, delay off, shop/domain, page URL.

## Non-goals

- Saving back to Prolo (read-only; Prolo's own form stays the place to save).
- Validating copy/translations, sending, scheduling.
- Firefox parity on day one (Chrome first; Firefox may follow if the APIs work).

## Anti-goals

- A preview that looks right in the tool but differs on the shop (own CSS reset, cached CSS, own popup render).
- Breaking the existing extension for the team on update (new required permissions disable it until accepted).

## How the shop shows a popup (recon 2026-12-01)

- Desktop HTML has empty containers `#front_overlay_subscription` and `#front_overlay_general`; mobile HTML has
  `#front_overlay`.
- The page bundle (`pictureserver.net/js/bundlesJS/<desktop|mobile>/…`) posts `/js_backend_shop.php` with
  `fn: "collect_blocks"` and `functions` including `show_front_overlay`. The response `res` carries
  `show_front_overlay_subscription` (HTML), `…_subscription_delay` (seconds), `…_subscription_showplace`
  (`center` / `bottomright` / `centralcorner`), `…_corner…`, `show_front_overlay_html_customer`, and the same set for
  `general`.
- The bundle then `setTimeout(delay)` → `$(container).html(html)`, `addModalFunctional()` (close handlers), position
  class (`bottom-right-fixed-position`), cookie `shop_show_overlay` (`subscription: "shown"` …) so it shows once.
  Skipped when `isNewsletterSubscribed()` (cookie `newsletter_user_subscribed=1`) or on `.login-page`.
- Variants on the client (same bundle): **customer** — when cookie `newsletter_user_subscribed=1` at page load and
  the response has `show_front_overlay_html_customer`, the bundle shows that HTML in `#front_overlay_subscription`
  at once and removes the cookie; it is also shown after submitting an e-mail that is already subscribed
  (`onNewsletterPopupSubmit(…, html_customer)`). **corner** — with showplace `centralcorner` the central popup shows
  after `delay`; on the document event `show_corner_subscription_popup` the bundle waits
  `show_front_overlay_subscription_corner_delay` and puts `show_front_overlay_subscription_corner` into the same
  container with class `bottom-right-fixed-position` (canvas hidden). `bottomright` = the main HTML, corner styling.
  The shim therefore only fills response fields and sets cookies; the bundle picks the variant itself.
- Mobile vs desktop is decided by the server: User-Agent **and the cookie `off_mobile`** (`0` = mobile, `1` =
  desktop) — the cookie wins over the UA. Narrowing the window alone gives the desktop page.
- `www.beliani.pl` sends no `X-Frame-Options` / CSP `frame-ancestors` → it can be framed. `dev.beliani.net` answers
  `401` (HTTP basic auth).
- Overlay record (overlay 174, shop 1 = CH): fields `name`, `overlay_type` (`subscription` / `general`), `delay` +
  `delay_unit`, `overlay_position`, `pause_centralcorner`, `dont_show_to_subscriber`, `show_on_all_pages`, and per
  language `html[<lang>]`, `html_customer[<lang>]`, `html_corner[<lang>]`, `html_corner_customer[<lang>]`
  (languages come from `?lang[]=<lang>&edit=Get`). The stored HTML is a full fragment: own `<style>`,
  `.banner_overlay` backdrop, own `#overlay-layer`, inline `<script>` using `$`. It contains server placeholders the
  shop replaces before sending: `[[subscribe_with_partners]]` (translation phrase) and `{{Title}}`-style
  `data-property-*` attributes.

## Approaches considered

1. **Local proxy + web editor (Python, in the toolset repo)** — iframes of the shop served through localhost with an
   injected shim. Live and interactive, but every user runs a server, and bot protection (`/7dgiuakb/init.js`) and
   absolute URLs make proxying the shop fragile.
2. **Playwright + screenshots** — exact, but the preview is pictures with 1–2 s lag, no hover / click / typing.
3. **Browser extension (picked)** — real browser, real cookies, no proxy. Fits the team's existing extension
   (WXT, React, Sass, release + updater) and it already has the user's Prolo session to load overlays.

Picked: 3, as a new module of prolo--extension (not a separate extension: already installed by the team,
auto-updates, Prolo session for free).

## Spike result 2026-12-01 (overrides the Design below where they differ)

- Frames inside a `chrome-extension://` page are cross-site: the shop's JS sees only `SameSite=None` cookies (cookie
  banner, `shop_lang` ignored). **The editor is therefore hosted on the shop's own origin**: a content script takes
  over the top-level tab `https://<shop>/#popup-preview` (`window.stop()`, own React UI); the frames are
  same-origin, all cookies are first-party. No preview page in the extension, no `cookies` permission — **no new
  permissions at all**.
- The mobile bundle's `checkWindowSize()` switches to desktop (`off_mobile=1` + reload) when `navigator.userAgent`
  is not a phone. The shim fakes an iPhone `userAgent` / `platform` / `maxTouchPoints` in the mobile frame at
  `document_start`. Result: real mobile layout, loaded once.
- The frame role is kept in `window.name` (per frame; `sessionStorage` is shared by same-origin frames). Before a
  frame navigates (`pagehide`) the shim re-sets its own `off_mobile` value.
- Both bundles call `window.SendToJsBackend(url, data, cb)` (`$.ajax` POST, `cb` gets the parsed object). The shim
  traps that global (`defineProperty` setter) and rewrites the response object — no XHR / fetch patching.
- Dev shop `www.dev.beliani.net` = shop id 1 (CH), language by URL path `/de/`, `/fr/`, `/it/`, `/en/`.
- Overlays are loaded from Prolo by the background service worker (the content script cannot fetch
  prologistics.info with credentials).
- Bot protection and dev basic auth do not interfere.

## Design

### Pieces

1. **Preview page** — new WXT unlisted page `src/entrypoints/popup-preview/` (React + Sass modules), opened as a
   full tab `chrome-extension://<id>/popup-preview.html`. Layout:
   - left: code editor (one tab per variant: guest, customer, corner, corner customer) + settings bar;
   - right: two iframes, desktop (~1440 px wide, scaled to fit) and mobile (~390×844), each with its own URL bar
     (default: shop home page) and a "Fire" button.
2. **Shop shim** — new content script `src/entrypoints/beliani-overlay.content/`, `world: "MAIN"`,
   `runAt: "document_start"`, `allFrames: true`, matches all `www.beliani.<tld>` + `dev.beliani.net`. Active **only
   when the page is framed by the preview page** (checks a marker in the URL hash/param set by the preview page and
   `window.top !== window`); on normal browsing it does nothing.
   - Wraps XHR / `fetch` (whichever `SendToJsBackend` uses — check in the bundle) for `/js_backend_shop.php`. When
     the request asks for `show_front_overlay`, it rewrites the JSON response: puts the editor code into
     `show_front_overlay_<type>`, the customer variant into `show_front_overlay_html_customer`, delay 0, the chosen
     showplace. Everything after that is the shop's own JS.
   - Before the page runs: removes `shop_show_overlay` and `newsletter_user_subscribed` cookies, so the popup always
     shows.
   - Listens to `postMessage` from the preview page (origin checked = the extension origin): `update` (new code →
     replace the container's HTML in place, no page reload), `fire` (reload the frame to run the full shop flow
     again, e.g. after changing position or type), `variant` (customer view).
3. **Prolo loader** — background handler (`messageRouter`) `popupPreview.loadOverlay {env, id, shopId, lang}` that
   fetches `shop_front_overlay.php?id=…&shop_id=…&lang[]=…&edit=Get` with `credentials: 'include'` and parses the
   fields above. Not logged in → clear error ("log in to Prolo prod/dev"), same pattern as `proloPagePreview.ts`.
4. **Entry buttons** — content script on `shop_front_overlay.php` (prod + prolodev): "Preview on shop" button that
   opens the preview page with `env`, `id`, `shop_id`, current language. Plus a link in the toolbar popup / side
   menu to open an empty preview.

### Desktop and mobile at the same time

Both frames are on the same domain, so they share the `off_mobile` cookie. The preview page loads them in sequence:
set `off_mobile=0` (via `browser.cookies`), load mobile frame, wait for its document response, set `off_mobile=1`,
load desktop frame. Later XHRs carry whatever value is current — harmless, because the shim replaces the overlay
part of the response anyway. If the bundle reads `off_mobile` client-side and that breaks one frame, fallback:
`declarativeNetRequest` session rule that sets the `Cookie`/`User-Agent` header for the mobile frame's requests
(identified by a marker param on the frame URL).

### Language and variant (builder's calls, made in the design)

- One language at a time; default = the language open on the Prolo page, switchable in the settings bar. The
  preview sets the shop's `shop_lang` cookie (the shop sets it, e.g. `shop_lang=polish`) to that language before
  loading frames — matters for multi-language shops (CH de/fr/it, BE fr/nl). Verify in the spike.
- Guest / customer: the shim sets or removes `newsletter_user_subscribed=1` before the frame loads; corner variants:
  showplace `centralcorner` and the shim dispatches `show_corner_subscription_popup` on "Fire corner".

### Placeholders

The shim cannot ask Prolo to replace `[[…]]` phrases. v1: show them as they are and list them in a panel
("not replaced in preview: `[[subscribe_with_partners]]`"); optional manual values per placeholder kept in
`storage.local`. `data-property-*="{{…}}"` attributes are left alone (they do not change what is shown).

### Permissions

Host access to every `beliani.*` domain (incl. `beliani.net`) is already a required host permission
(`LINK_PREVIEW_DOMAINS` in `wxt.config.ts`) — nothing new there. New: `cookies` (required; Chrome shows no install
warning for it, so the update does not disable the extension). `declarativeNetRequestWithHostAccess` only if the
fallback below is needed — then as `optional_permissions`, requested on first use, because it would warn.

### State

Editor content, last overlay id/shop/env, frame URLs and splitter sizes in `storage.local` (survive reload).
Nothing is written to Prolo.

## Risks to check first (spike, throwaway)

1. Cookies inside frames of an extension page: Beliani cookies are `SameSite=Lax` (`skin`, `shop_lang`) or default
   (`PHPSESSID`). Chrome treats extension pages with host permission as same-site, but confirm the shop loads with
   session + language in the frame.
2. Bot protection (`/7dgiuakb/init.js`) inside a frame.
3. The shim wins the race: patching before the bundle captures XHR/`fetch`/jQuery.
4. `off_mobile` sequence gives one mobile and one desktop frame at the same time.
5. `www.dev.beliani.net` basic auth inside a frame (browser prompt or must log in once in a tab first), and how
   the dev shop selects shop + language. This is the v1 target, so it is a gate too.

The plan starts with this spike as a gate and plans the iframe layout only. If 1 or 2 fail, stop and come back
with the result; the fallback gets its own plan. Fallback layout: the preview page drives two real tabs/windows (desktop tab + 390×844 popup
window) instead of iframes, with the same shim and editor (editor then in the Chrome side panel).

## Left to the builder

- Editor component (CodeMirror 6 via `@uiw/react-codemirror` or plain textarea + highlight) — pick, keep the bundle
  small.
- Exact desktop width/scale, splitter, look (follow existing `_variables.scss`).
- Where `SendToJsBackend` hooks in (XHR vs `fetch` vs `$.ajax`) — read the bundle.
- Tests: `bun test` for the overlay HTML parser and the response rewriter (pure functions); manual check via
  `bun run dev` on beliani.pl + prolodev overlay 174.
