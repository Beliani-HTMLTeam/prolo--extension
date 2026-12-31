# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

WXT-based Chrome (MV3) extension used internally by Beliani's HTML/marketing team to add productivity tooling on top of an internal admin system at `prologistics.info` (production) / `prolodev.prologistics.info` (dev). It is a collection of independent content scripts injected into specific admin pages (issue tracker, shop content editor, banner uploader, push notifications, etc.), not a single-page app.

## Commands

Package manager is **Bun** (`bun.lock` present); npm/pnpm also work per `README.boilerplate.md`.

- `bun run dev` — start WXT dev server with hot reload against Chrome, opens configured start URLs (`https://prologistics.info`, `https://prolodev.prologistics.info`)
- `bun run dev:firefox` — same, targeting Firefox
- `bun run build` — production build to `.output/chrome-mv3/`
- `bun run build:firefox` — production build for Firefox
- `bun run zip` / `bun run zip:firefox` — build and zip the extension for distribution
- `bun run compile` — `tsc --noEmit`, use this as the type-check/lint gate (no ESLint/test runner configured)
- `bun run format` / `bun run format:check` — Prettier (config in `.prettierrc`; `.prettierc.json` is a duplicate, keep both in sync if editing)

Unit tests are few: `bun run test` (`bun test`) runs the `*.test.ts` files (they start with `/// <reference types="bun" />`, because TS 7 does not auto-load `@types`). `popup/test.js` is a leftover boilerplate stub, not a real test. Verify changes with `bun run compile` and, for UI-affecting changes, `bun run dev` loaded against a real prolodev page.

## Architecture

### Entrypoints = independent mini-apps, not routes

Everything under `src/entrypoints/*.content/` is a **separate WXT content script**, each with its own `matches` URL pattern in its `index.ts`/`index.tsx`, scoped to one specific PHP page or path on `prologistics.info`. There is no shared router — a script only ever runs on the admin pages it matches. When working on a feature, first check the entrypoint's `matches` array to know which page it targets:

| Entrypoint | Matches (approx.) | Purpose |
|---|---|---|
| `issue.content` | `/react/logs/issue_logs/*` | Large mini-app: issue dashboard overlay — checklist generation/tracking, family table, planning modal (spam/newsletter planning), banner updater, comments/mentions. This is the largest and most actively developed entrypoint. |
| `shop_content.content` | `shop_content.php*` | `page/`: new page of one content (`?id=`) above the native code editors; ordering, master category, keywords, pop-up info, options, translation buttons, comments and email protocol are left out on purpose (classic page only, a save sends their stored values); the rest of the native page is hidden, back with "Classic page" (which keeps the floating tools of `tools.ts`). The textareas stay native on purpose: only their rows are marked and placed with CSS, do not rebuild, move or style them. The hidden native form is the only source: the cards mirror its fields and write into it (`page/native.ts`), a save presses the page's own buttons in the order of "Real update" (Update next to each edited code, 3 s, main Update) after comparing the server's version with the one this tab opened. Whether the main Update alone stores the code is not known |
| `shop_cat.content` | `shop_cat.php*` | `page/`: titles and links of one category (`?cat_id=`) in all languages, one row per shop in the order of the global translations sheet, with "Copy titles", "Copy links" and the way back to the shop catalogue, nothing else on purpose; editing is on the classic page ("Classic page", with the old copy buttons). The server needs 5 to 8 s for the native page, so the rule `public/rules/shop_cat.json` (declarativeNetRequest) opens the light page of `/react/settings_page/shop_catalogue_settings/` instead, and `shop_cat_preload.content.ts` puts the address back at `document_start` and asks for the texts. The rule takes only addresses with nothing but `id`, `cat_id`, `shop_id`; it is off while the classic page is chosen (`background/shopCat.ts`), and `&prolo_native=1` always leads to the native page. Texts come from `/api/shopCatalogue/translations/` of shop 1, the only shop with all languages (texts were the same in the 4 other shops compared); what it does not have is read from the native page, which stores the asked `lang[]` as the user's saved languages of the shop (also used by the shop catalogue), so they are put back. Never request `shop_cat.php` without a `cat_id`: every such request takes a new category number |
| `shop_catalogue.content` | `/react/settings_page/shop_catalogue*` | Shop catalogue in place of the native page (hidden, back with "Classic page"): category tree with one line per shown language (default English and Polish), all native filters (same address format, plus `search`), checks (missing or too long texts, active without SA), editing of texts, orderings, status and icons, export, import, cache. Uses the page's own JSON API (`/api/shopCatalogue/*`); its own small script `shop_catalogue_preload.content.ts` sends the first requests at `document_start`, before the native scripts load, and the page takes the answers from the shared global scope. The page itself must not start that early: `sonner` needs the `<head>` as soon as it is imported. Texts of all shown languages come in one request, that is faster than one per language. A status change is always asked for with `preview: true` first (`setStatusSelected`), the dialog shows what the server would change. A text is compared with the server's when its dialog opens (a colleague's change is shown). Orderings are collected and saved together; what the server does not take stays marked as unsaved. Categories that take their content from another one cannot be changed here (status, icon and the shared texts). Column presets come from Shop Catalogue Settings and set the languages too. A choice of languages is saved for the shop only with a main one, the native page cannot be opened without. Writes, export and import were tested only with intercepted requests |
| `cgb-banners.content` | `shop_banners.php*` | Banner upload buttons/UI |
| `news_email.content` | `news_email.php*` | `page/`: new page of one newsletter (`?id=`) around the native body editor; the rest of the native page is hidden, back with "Classic page". The editor stays native on purpose (its rows are only marked and placed with CSS, never moved; its own "Update body" / "Paste and update body" save it): do not rebuild it. There is no API: a save loads the page again, compares it with the version being edited (a colleague's change is a conflict), posts the native form's fields with the body exactly as stored (`readStoredBody`) and reads the result back; the hidden native form is kept in sync, because "Update body" submits all of it. Details, reminder and the issue dialog press the hidden native controls (`page/native.ts`). The view a body with errors leads to (`&validate_message=1`) stays native. "Run again" / stop of a sending stay on the classic page. The rest of the folder is the Sunday newsletter dashboard and the tools of the classic page |
| `push.content` | `push_notifications.php` | Push notification tooling |
| `newsletter_planning.content` | `/react/reports_page/newsletter_planning*` | Planning tool (packs grouped by newsletter family and named after the CHDE newsletter, send time 07:00, or a picked future time when the date is today, past plans are blocked, START arms in one go only when the QA sheet issue of that date has the newsletter ticked in "Newsletter Testing approved", else one confirm per pack; page reloads after a clean Set date / START; remove old rows) via the page's `/api/newsletterPlanning/*` JSON API — successor of the old `spam_plan.php` scripts |
| `newsletter_templates.content` | `/react/settings_page/newsletter_templates*` | Newsletter templates in place of the native page (hidden, back with "Classic page"): all sellers by default (the native page shows none without `seller=`), native filters (same address format, plus `search`), sorting, selection (Shift for a range), move to inactive / active with undo, new newsletter. The SMTP column is left out on purpose. Uses the page's own JSON API: `POST /api/newsletterTemplates/list/` (at most 500 rows per page, no search on the server) and `.../update/`. The active newsletters (about 1,100) are loaded completely and filtered here; the inactive ones (over 36,000) 500 at a time, all of them only for a search or another sorting. `update` flips the state of the IDs it gets, so the active list is read right before (only IDs on the other side are sent) and right after. The first requests are sent at `document_start` by `newsletter_templates_preload.content.ts`. Moving and creating were tested only against a mock of the API |
| `purge.content` | `purge.php*` | Purge page in place of the native one (hidden, back with "Classic page", which keeps the old tools of `purge.ts`): addresses, saved addresses (`purgeSavedUrls` in the page's localStorage, shared with the classic page), several shops at once, count, results per shop, stop and retry. There is no API: `native.ts` posts the native form's fields per shop; the server redirects to the page, which shows the answer once from the session (`<pre>`: `Current url: …` per address, `Response: N`), so requests must run one after another. An empty address field is never sent. "Immediate" is offered only when the native page shows its row (right `allow_immediate_purge`). The count is also 1 for addresses that do not exist, so `Response` tells how many addresses were taken, not that a page was refreshed. Count and purge answer alike (checked on prod 2026-12-30, 21 shops); without an answer the row says "Accepted without an answer" |
| `purge_date.content` | `<all_urls>` | Purge date badge on the shops, with "Send to Purge" (`background/purge.ts`) |
| `saved_details.content` | `saved_details.php*` | Products dashboard for the SA list (overlay): names load on open, sellers / prices / status only after "Fetch details"; fetch engine in `engine/` (one queue: concurrency + rate limit + global 429/5xx backoff, retry, typed results, our 21 shops only: `OUR_MARKETS` in `engine/sellers.ts` + master, same as the constructor's `allowedSellers`), state in `model.ts`, cache per list in `storage.local`; outputs `products.json` for the constructor. `fetchProducts` is reused by `news_email` |
| `constructor-bridge.content` | `http://localhost/*` (only ports 5500 / 5000) | Fetches products for the constructor: page `postMessage` → port → `background/constructorProducts.ts`, which reuses the `saved_details.content` engine; also the SA list of an issue (`background/constructorSaList.ts`, "SA Details link" field); protocol in `src/constructor-products/` |
| `paste_button.content` | `news_email.php*`, `shop_content.php*` (`world: "MAIN"`) | Injects a paste-helper button into page (MAIN world, not isolated) |
| `start_page.content` | `start.php*` | Start page: issue board of a team (default board 13) from `/api/issueLog/list`, with filters, collapsible columns, missing translations / approvals per issue (one checklist request per visible card), unread-comment markers and the `issue.content` chat in a side panel. Successor of `content/start.php/issue.js` in the old "Prolo power tool" extension, whose board it hides when both are installed |
| `issue_list.content` | `/react/logs/issue_logs` (the list only) | Issue log list in place of the native one (hidden, back with "Classic page"): table and board with drag and drop, all native filters (same address format), saved filters, bulk changes, new issue, comments drawer of `start_page.content`. Writes go to the native `/api/issueLog/*` calls (GET, except the board move) and are read back, because the server can answer 200 and ignore a change. Export, print, attachments, approval requests and tags with mandatory fields stay on the classic page |
| `timestamp_filter.content` | `timestamp_filter.php*` | Time stamps in place of the native page (hidden, back with "Classic page"): all native filters (same address format), totals, sorting, grouping by week / person, empty columns hidden, changes of time, comment, event and supervisor approval. There is no read API: every filter loads the native page and `parse.ts` reads its table (unknown columns are passed on as text). Writes are the native requests (`js_backend.php` `change_timestamp`, `/api/userTimestamp/timeChangeApprove/`), then the page is loaded again to see what the server took. Accounts without `loggedUserCanChangeTimestamp` send a request to their supervisor instead of changing a time. Accounts that see only themselves get about two months, cut without a message (`getCutOff`). The hidden native form is still needed: billing period, report buttons, and the lists of people, which a native script fills after loading, but only while their selects are in the visible area (so the form is made invisible, not `display: none`) |
| `vacation_sickness.content` | `emp_vacation_sickness.php*` | Vacations and sickness in place of the native page (hidden, back with "Classic page"): all native filters (same address format), summary, list and timeline, apply, changes of days / type / comment, supervisor answers and "approve all", export. There is no read API: every filter loads the native page and `parse.ts` reads its table. Writes never send a request themselves: `native.ts` opens the native page in a hidden same-origin iframe, presses its controls (its scripts check the rights and send the request; bootbox questions are passed on as `confirm` / `prompt`) and then loads the page until it shows the change. Built with an account that sees only itself: the controls supervisors get (approval selects, enabled days and type) are assumed from the markup, not seen. Applications for a free weekend (`weekend_username`) are only on the classic page. Table and controls are styled by `issue_list.content` and `timestamp_filter.content` |
| `employees.content` | `/react/settings_page/employees*` | Employees in place of the native page (hidden, back with "Classic page"): directory, vacation calendar, education and time stamp views, all native filters (same address format, plus `search`), photos and the hover card. Uses the page's own JSON API (`/api/employees/*`, `POST list` with a JSON body); photos and supervisors come from `filtersOptions?type[]=employees` (3 MB, everybody, keyed by login). Status filter and search are done here, the server does not know them. Writes (monitoring, active / inactive, educations) are read back from a new list, because the server can answer 200 and ignore a change. The calendar gets only colours from the server: their names come from today's statuses, some stay unknown. Adding an employee is left out on purpose (classic page only). Built with an account without any rights (`rights` all 0): active / inactive, educations, print, export and the extra columns follow the native bundle and were tested only with faked rights and intercepted writes |
| `sidemenu.content` | `<all_urls>` on the domain | Side menu injected across all admin pages |
| `updater.content` | whole domain | Background update checker (`checkForUpdate`) |
| `newtab` | new tab page | Custom new-tab override |
| `popup` | extension toolbar popup | Popup UI |
| `shop_front_overlay.content` | `shop_front_overlay.php*` | "Preview on shop" button → Popup Preview |
| `popup-preview-boot.content` | every `beliani.*` shop (tiny) | Takes over `https://<shop>/robots.txt#popup-preview…` (shop pages with that hash are redirected there), asks background to inject the editor |
| `popup-preview.content` | runtime only (`registration: 'runtime'`) | Popup Preview editor (React + CodeMirror, shadow root) on the shop origin |
| `popup-preview-frame.content` | every `beliani.*` shop, all frames, `world: "MAIN"` | Inside preview frames only: fakes a phone UA (mobile frame), traps `SendToJsBackend` and puts the editor's code into the `collect_blocks` overlay answer |
| `background.ts` | service worker | See below |

Popup Preview: shared code (parser, rewriter, protocol, state, tests) in `src/popup-preview/`; design and spike results in
`docs/superpowers/specs/2026-12-01-popup-preview-design.md`. The editor must live on the shop origin — frames inside a
`chrome-extension://` page are cross-site and the shop's JS then sees no `SameSite=Lax` cookies. It lives on the shop's
`robots.txt` (no shop scripts); stopping a shop page with `window.stop()` left the tab unpainted. Shop phrases
`[[key]]` come from Prolo Settings → Shop Translation (`/api/rest/translation/list?table=translate_shop&languages[]=…`);
the key is assumed to be the master (English) text in snake case.
Checked 2026-12-01 on prod (232 overlays, 21 shops): only `[[subscribe_with_partners]]` and `[[email]]` are used, both
resolve in all 19 languages; for duplicate keys the first row wins. Frames load the overlay language's path
(`langPath`: every prod language has one, CH German `/de/`, germanDE `/dede/`; dev is CH only). Preview frames do not
count as traffic: `_attStatus='denied'` (the shop's own consent gate for GTM / PageSense / lgtrk templates) plus
tracker scripts added at runtime (Google tag gateway `/sumj/`, Meta proxy `/<8>/sdk.js`, GTM, Reddit, OpenAI, …) are
never inserted, and the `/rum_collect.php` beacon is dropped. Shop facts: the mobile bundle shows only subscription
overlays (always as a bottom sheet, in `#front_overlay`), general overlays desktop only.

Root-level `src/entrypoints/index.content.tsx` is a boilerplate/example content script (placeholder React overlay) — treat as reference scaffolding, not a load-bearing feature. Product fetching lives only in `saved_details.content` (Products dashboard on the SA details page); the popup no longer fetches products.

### Background service worker (`src/entrypoints/background.ts`)

Central message hub (`browser.runtime.onMessage`) other content scripts talk to via `action`-tagged messages. Key responsibilities:
- IndexedDB-backed zip storage (`ZipStorage_SW`) for banner assets uploaded from `cgb-banners.content`
- Sequential multi-tab processing queue (`processTabsSequentially` / `processNextInQueue`) that opens one admin tab per shop, waits for `tabs.onUpdated` complete, injects scripts via `browser.scripting.executeScript` to fill file inputs, then advances to the next queue item
- `openPurgeAndSubmit` — opens a hidden tab to submit the purge form via `fetch` with `credentials: 'include'`
- Shop id/slug mapping and cashback-campaign language mapping (`COUNTRY_CASHBACK`) live inline in this file, duplicated conceptually with `issue.content/lib/shopConfig.ts` and `shopIdMap.ts` — check both when changing shop lists

Content scripts and the background worker communicate exclusively through `browser.runtime.sendMessage` / `onMessage` with an `action` string field; there is no typed message bus.

### `issue.content` internal structure

This is the most complex entrypoint — treat it as its own app:
- `api/` — all network calls. Two backends are involved: the admin site's own REST-ish endpoints (`${window.location.origin}/api/...`, called via `axios`, cookie/session auth from the page) and an external `zrok` tunnel (`ZROK_BASE`) used for spreadsheet translation lookups, wrapped with timeout/retry helpers (`withZrokTimeout`, `withLongTimeout`, `withRetry`)
- `lib/` — static config/types: shop code ↔ id maps, shop ordering per table type (`shopConfig.ts`, `shopIdMap.ts`, `shopMaps.ts`), shared `types.ts`
- `components/` — feature UI: `FamilyTable` (+ `familytable/` subcomponents), `PlanningModal` (+ `planningmodal/`), `UpdaterModal` (+ `updater/`), comment/mention pickers (`pickers/`)
- `utils/planning/` and `utils/updater/` — business logic (hooks + pure helpers) backing the planning and banner-updater modals, kept separate from presentational components
- Shop codes (`UK`, `PL`, `DE`, `CHDE`, `CHFR`, `BEFR`, `BENL`, etc.) are the recurring domain identifier throughout this entrypoint and in `background.ts` — several countries split into multiple "shops" by language (Switzerland → `CHDE`/`CHFR`/`CHIT`, Belgium → `BEFR`/`BENL`)

### Shared UI shell (`src/components/`)

`AppProviders`, `Overlay`, `OverlayToggleButton`, `TopBar`, `Modal` and the `useOverlayVisibility` hook (cookie-persisted per-issue visibility) form a reusable overlay-panel pattern used by `issue.content` and available to other entrypoints. Prefer reusing this shell rather than building a new floating panel per entrypoint.

### Path alias

`@/*` maps to `src/*` (see `tsconfig.json`). Use it for cross-entrypoint imports (e.g. `@/entrypoints/push.content/helpers/slugMapper`) instead of relative `../../..` paths.

### Extension manifest (`wxt.config.ts`)

- `srcDir: 'src'`, React module via `@wxt-dev/module-react`
- Permissions: `identity`, `tabs`, `scripting`, `activeTab`, `storage`, `notifications`, `declarativeNetRequestWithHostAccess` (only the rule of `shop_cat.content`); host permission limited to `*://*.prologistics.info/*`
- Google OAuth2 client configured for Calendar (readonly) + userinfo scopes
- Dev builds get a `(DEV)` suffix appended to the extension name via the `build:manifestGenerated` hook
