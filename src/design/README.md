# Foundation design contract — 2.0.10

Canonical owner: `TrilemmaFoundation/website_v2`. The contract is vendored byte-for-byte into
other repositories (Next 16 + Tailwind 4, Docusaurus 3, Vite + Tailwind 3). `contract.json`
records the version and a SHA-256 per file under `src/design/` (including `assets/`). The
checker embeds the same canonical values, so a vendored copy is verified against values
that travel with the checker, not against its own manifest alone.

## Rules

1. Every Foundation site renders `FoundationHeader` and `FoundationFooter` from this contract.
   No site keeps its own copy of the chrome.
2. Subdomains pass their own `items` and `siteName`. They never pass www's link list.
3. The footer is identical everywhere. Site-specific content (search, docs navigation, callouts)
   is page content above the footer, not inside it.
4. Header and footer are presentation only. Routing and data stay in the host.
5. Edit here, then release. Only the canonical repository may run `--update`:
   1. change files here, then `node scripts/check-design-contract.mjs --update` (refuses
      unless `design.config.json` has `"canonical": true`);
   2. bump `version` in `contract.json` when the design changes;
   3. `npm run check:design`, `npm test` (design tests live here only), and the visual gate;
   4. `node scripts/sync-design.mjs --to <repo> [<repo> ...]` (refuses the canonical repo);
   5. in each target run `npm run check:design`, then open one PR per repository.

## Files

| File | Purpose |
| --- | --- |
| `FoundationHeader.tsx` | Fixed header, desktop navigation, mobile panel, optional site name and extra actions |
| `FoundationFooter.tsx` | Footer: logo, social links, disclosure, copyright, legal links |
| `FoundationLink.tsx` | Link contract and the new-tab cue shared by header and footer |
| `useFoundationMenu.ts` | Menu state, focus, dialogs, scroll lock, inert targets (internal API, exported for tests) |
| `chrome.css` | Plain CSS for both components. Unlayered. Import after `tokens.css` |
| `tokens.css` | `--tf-*` design tokens, including `--tf-chrome-z` for header and panel stacking |
| `navigation.json` | Header items (www), social links, legal links, disclosure, origins |
| `assets/` | Canonical images, served from `/foundation/` (see Assets) |
| `contract.json` | Version, canonical repository, SHA-256 per file |

## Props

```tsx
<FoundationHeader
  items={items}              // { type: "link" | "cta", id, label, href, newTab?, activePaths?, placement: "left" | "right", variant? }
  currentPath={pathname}     // drives aria-current; a change closes the mobile menu
  homeHref="/"               // www: "/"; subdomains: the Foundation origin
  siteName="Data"            // subdomains only; bold link at the start of the header
  siteHref="/"               // optional; defaults to homeHref
  extraActions={<Search />}  // optional; mounted once (see Extra actions)
  LinkComponent={RouterLink} // optional host router link for internal hrefs
  onMenuChange={setOpen}     // optional
  scrollContainerId="page-scroll-container" // optional; default shown
  inertTargets={[]}          // optional CSS selectors made inert while the menu is open
/>

<FoundationFooter
  LinkComponent={RouterLink} // optional, as above
  isFoundationSite           // true on www: legal links stay internal; otherwise resolved against the Foundation origin
  inert={menuOpen}           // other footer attributes pass through; a className is merged
/>
```

`LinkComponent` receives `href`, `className`, `children`, `aria-current`, `onClick`, `tabIndex`
and `ref`. External hrefs and `newTab` links always render a plain `<a>`. `newTab` links get
`target="_blank" rel="noopener noreferrer"` and a visually hidden " (opens in a new tab)" cue.

## Requirements

- **React 19** (19.x in every host). The components use `ref` as a prop and do not use `forwardRef`.
- **Client boundary.** The design files carry no `"use client"` directive, so Vite builds stay
  warning-free. Render the header and footer from a host module that starts with `"use client"`
  (in Next, a client component). Define `LinkComponent` in a client module too, and pass it
  from that boundary.
- **Automatic JSX runtime** and **`resolveJsonModule`** (`navigation.json` is imported by the footer).
- **Global CSS** imports `tokens.css`, then `chrome.css`. `design.config.json` names the host's
  global CSS files (`hostStyles`); the checker asserts that order there.
- **Hide the host's own navbar and drawer.** Docusaurus and other hosts with their own top navbar
  or mobile drawer must hide them where this header renders; otherwise two headers stack.
- **Fonts:** Roboto is loaded by the host. The stack falls back to system UI.
- **Coverage:** hosts exclude `src/design/` from their own coverage. It is vendored and tested
  upstream (`src/__tests__/design` in website_v2, branch coverage about 97%).

## Layout and offsets

- The header is `position: fixed`, 3.5rem high (4rem from 640px), and stacks at `--tf-chrome-z`
  (50). It is not sticky. The logo stays centred at any text size: the side columns shrink
  (`minmax(0, 1fr)`) instead of pushing it off centre.
- 3.5rem/4rem is the minimum. At 1024px and wider, links and buttons that do not fit on one row
  (enlarged text, long labels) wrap, and the header grows to hold them. On www at 200% text it
  is 196px from 1024px to at least 1536px, where one row would be 128px. At these widths the
  side gutters do not grow past 24px.
- Pages offset their content by the measured header height, which can exceed
  `--tf-header-height`. The header publishes it as
  `--foundation-shell-height` on `<html>` (ResizeObserver, removed on unmount). Use:

  ```css
  padding-top: var(--foundation-shell-height, var(--tf-header-height));
  ```

  Server output has no measured height, so prerendered pages use `--tf-header-height`.
  With JavaScript off the header is in flow and `--tf-header-height` is 0 (see below), so the
  same offsets add no space.

- The site name and the primary links share one flex container in a single grid cell. Long
  labels wrap within that cell, so they cannot overlap each other or the site name, and the
  header grows to hold the second row. Keep subdomain link labels short. At 1024px, four
  long labels wrap (`scripts/check-header-overlap.mjs` checks the layout at 1024 and 1280).
  The site name is at least 2.75rem (44px) high and wide, with its text centred. A long name
  truncates at the end with an ellipsis, keeps a gap before the logo, and stays the link's full
  accessible name. Below 1024px, when its column is 7.5rem or narrower (enlarged text, or a very
  narrow screen), the name may wrap between words first; a single word wider than the column is
  still truncated. At 200% text on a 320px screen the 44px minimum (88px) is wider than the
  header column, so the name touches the logo.

## Notches and the home indicator

With `viewport-fit=cover` in the host's viewport meta, the header and footer backgrounds run to
the screen edges and their contents stay clear of the notch areas and the home indicator. The
open mobile panel does the same. Do not also pad `body` with `env(safe-area-inset-*)`: it frames
dark sections with bars of the page background, and insets the footer twice. Inset the host's own
content containers instead. On touch devices www also gives `body` the footer's colour, so the
strip behind Safari's toolbar at the end of the page matches the footer, and paints its light page
background on `#root`. It does so only while the footer is on screen: Safari can show the `body`
colour for a moment before a loading page paints. Without `viewport-fit=cover` every inset is 0 and nothing changes.

## Footer

Each social link is a 2.75rem (44px) square target. Below 640px the six links share one row
when they fit (320px with normal text, where the column gap shrinks to about 5px). When text
is enlarged they wrap onto more rows, centred, and stay inside the container. At 640px and
wider they sit in a wrapping flex row.

From 640px the copyright and legal links share a row. When they do not fit together (640-767px
at normal text), the links move to their own row below, starting at the left.

iOS Safari turns the street number of the registered office into a phone link. Every host adds
`<meta name="format-detection" content="telephone=no">` (Next: `formatDetection: { telephone: false }`).
`chrome.css` also keeps a detected link in the footer looking like text.

## Prerendered and no-JavaScript output

- The prerendered header (on www: `/`, `/donate`, `/privacy`, `/terms` and `/charter`) is the same fixed header as the hydrated one: the
  menu button and the hidden mobile panel are included, so JavaScript users see no change at
  hydration. Prerendered `<main>` elements offset their content by `--tf-header-height` until a
  script measures the header, so a wrapped header covers the top of the content until then.
  www's `PageLayout` uses its own `--header-height` alias, defined in `src/index.css` as
  `var(--foundation-shell-height, var(--tf-header-height))`. That alias is www-only and not part
  of the contract; hosts use `--foundation-shell-height` with the `--tf-header-height` fallback.
- The link row is inside `<noscript>` in the header. Scripts never render it, so it appears only
  with JavaScript off. With JavaScript off, the noscript styles make the header static, hide the
  bar and panel, and set `--tf-header-height` to 0 so offsets add no space. The row holds the
  logo, the site name (subdomains), and every header item. `extraActions` need script and are not
  in the row.
- `e2e/no-script-navigation.spec.ts` checks reachability at 390px with JavaScript off, and that
  the prerendered header is fixed with no fallback row while scripts are blocked.

## Extra actions

`extraActions` is mounted once. It goes in the desktop action group at 1024px and wider, and
inside the mobile panel below 1024px. The first render and server output use the desktop group;
after mount a `matchMedia("(min-width: 1024px)")` listener moves the node. Moving it remounts it,
so keep its state outside the node.

In the mobile panel, a click on a link among the extra actions closes the menu like a menu item,
before the link's own handlers and router run, even if they call `preventDefault`. The menu stays
open for buttons and `<summary>`, modified clicks, new-tab and `download` links, links with
`role="button"`, and links to the current address without a hash (including `href="#"`; a
trailing slash makes no difference). A link with `aria-current="page"` and no query or hash of
its own also keeps the menu open when only the current address has a query.

## Mobile menu behaviour

- Escape and outside pointer-down close the menu and restore focus to its button. Both are
  ignored when the event target sits in a host dialog (`[role="dialog"]`, `[aria-modal="true"]`,
  `dialog[open]`), or when Escape was already default-prevented. Focus is not moved into the
  button when it is inside a host dialog.
- Every Tab and Shift+Tab inside the open menu is handled by the trap, not left to the browser
  (WebKit does not tab to buttons natively). Focus moves one step through the menu button and
  the panel controls, in DOM order, and wraps at both ends. Focusable controls include links,
  buttons, inputs, selects, textareas, `<summary>`, and contenteditable elements. Disabled
  controls, `type="hidden"` inputs, anything inside a `[hidden]` element, and the content of a
  closed `<details>` (its `<summary>` stays focusable) are skipped. The trap is off while focus
  is in a host dialog.
- Body scroll is locked while open. The lock saves each body inline style it changes (overflow,
  position, top, width) and restores exactly those values. It also locks `scrollContainerId`
  (default `page-scroll-container`) when present, and makes `inertTargets` inert, restoring each
  element's prior `inert` state.
- The offset is restored on close, unless the path changed while locked (Back/Forward). A mobile
  link closes the menu and restores the offset synchronously, before the host router or the
  browser leaves the page, so Back returns to where the reader was. This holds only if
  `LinkComponent` calls `onClick` before it navigates (React Router, Next and Docusaurus links do).
  If the router has changed the pathname by the next frame, the page then goes to the top before
  the old offset is drawn: iOS Safari could report that offset back after the host's own scroll
  and leave a short new page at its end.
- The host opens a new route at the top, as it must for desktop links. A Next host that sets
  `scroll-behavior: smooth` on `<html>` also adds `data-scroll-behavior="smooth"` to that tag, or
  the new page visibly scrolls up from the restored offset.
- Not handled, and Back then returns to the top: browser Back or Forward while the menu is open,
  and a navigation that a script starts while it is open without a link being clicked (for
  example choosing a result in `docusaurus-search-local`, which calls `history.push`).
- Also not handled: Next's App Router usually changes the address after the next frame, so the page
  does not go to the top early there. Measured on iOS 27.3, real Next pages always opened at the
  top, but a page that gets much shorter within about 50ms of opening could still end at its end.
- The menu closes on route change and when the viewport crosses to desktop, moving focus to the
  active desktop link (or the logo).
- The mobile panel is `inert` while closed, and its links carry `tabIndex=-1`. It is also
  `visibility: hidden` once it has faded out, and visible from the first frame of opening so
  focus can move into it.

## Assets

`assets/` is served from the site root at `/foundation/` (`symbol.svg`, `wordmark.webp`,
`social/*.svg`). Hosts serve it from `public/foundation/`, or `static/foundation/` in Docusaurus.
Hosts must be served from the root: no `basePath` or `baseUrl`. Subpath hosting needs a
different asset strategy, which this contract does not provide.

## Validation

- `npm run check:design`: the embedded canonical values, `contract.json`, every file hash,
  asset copies under `public/` or `static/`, the host's `tokens.css` before `chrome.css` order,
  and, with `--peers <dirs>`, byte-for-byte peer copies. This is the only check hosts run.
- `design.config.json` holds per-repo settings. It is not checksummed.
- `scripts/check-header-overlap.mjs`: site name and four left links at 1024px and 1280px.
- `scripts/visual-equality.mjs`: capture before and after a change, then compare www.
  Comparison requires the same nonempty set of PNG filenames in both directories.
- `e2e/no-script-navigation.spec.ts` (preview build): prerendered header reachable at 390px.
- `scripts/visual-equality.mjs`, `scripts/check-header-overlap.mjs`, and the design tests
  (`src/__tests__/design`) live only in the canonical repository. Hosts do not have them, so
  they run `npm run check:design` and their own tests. Do not copy them into a host.

## Adopting in a host

1. **Global CSS.** Import `tokens.css`, then `chrome.css`, in the file(s) named by `hostStyles` in
   `design.config.json`. `check:design` fails if the order is wrong.
2. **Client boundary.** Render `FoundationHeader` and `FoundationFooter` from a module that starts
   with `"use client"` (in Next, a client component). Define `LinkComponent` in a client module too,
   and pass it from that boundary. The design files carry no directive.
3. **LinkComponent.** Pass the host's router link so internal hrefs navigate client-side. New-tab
   and external links always render a plain `<a>`.
4. **scrollContainerId and inertTargets.** The menu locks `page-scroll-container` by default. If the
   host's scroll container has another id, pass it as `scrollContainerId`. Pass the page content
   selector(s) as `inertTargets` so they are inert while the menu is open.
5. **Offsets.** Pad page content with `var(--foundation-shell-height, var(--tf-header-height))`
   (see Layout and offsets). Prerendered pages use `--tf-header-height`.
6. **Coverage.** Exclude `src/design/**` from the host's coverage. It is tested upstream.
7. **Host navbars.** Hide the host's own top navbar and mobile drawer wherever this header renders,
   so two headers never stack (for example Docusaurus's navbar). In Docusaurus, swizzle
   `@theme/Navbar` and keep a `.navbar` wrapper around the header: the docs TOC reads
   `.navbar` for its offset and fails without it.
8. **Assets.** Copy `assets/` to `public/foundation/` (or `static/foundation/` in Docusaurus).
   The host is served from the root.
9. **Lint.** The files are clean under `eslint-config-next` (`react-hooks` and `@next/next`
   rules) and Biome, so a host need not ignore `src/design/`.
10. **Verify.** Run `npm run check:design` in the host.

## Changelog

- **2.0.10**
  - Mobile menu: Back returns to the reader's place after following a menu link (it returned to
    the top), including links among `extraActions` (see Extra actions). Cmd/Ctrl-clicking a menu
    link no longer jumps the page to the top. Hosts must
    scroll new routes to the top themselves; Next hosts with smooth scrolling add
    `data-scroll-behavior="smooth"` to `<html>`.
  - Mobile menu: a page opened from the menu no longer jumps down shortly after opening on iOS
    Safari, which could report the old offset back after the scroll to the top. The frame after a
    menu link changes the address, if the page has not moved, the header scrolls it to the top.
  - Footer: an iOS-detected data link (the street number) keeps the footer's text colour and no
    underline. Hosts also add the `format-detection` meta (see Footer).
  - Header: the gap between two action buttons is 0.5rem on desktop (was 0.25rem below 1280px)
    and 0.75rem in the mobile panel (was 0.25rem).
  - Site name: below 1024px it may wrap between words when its column is 7.5rem or narrower,
    instead of being cut.
  - Footer: at 640-767px the legal links get their own row instead of wrapping beside the
    copyright.

- **2.0.9**
  - Mobile panel: `visibility: hidden` while closed. iOS Safari could paint a light bar behind
    its toolbar from the closed, transparent panel.
  - Landscape phones: the header, footer and mobile panel keep their contents out of the notch
    areas, and the footer clears the home indicator. Hosts with `viewport-fit=cover` must drop any
    safe-area padding on `body`. Layout is unchanged where the insets are 0.

- **2.0.8**
  - Header: at 1024px and wider, wrapped rows no longer spill below the bar. The header grows to
    hold them (it was a fixed 3.5rem/4rem), and the side gutters stop growing at 24px. At the
    default 16px text size, layout is unchanged while the content fits one row. Hosts must
    offset content by `--foundation-shell-height`, not `--tf-header-height` alone.

- **2.0.7**
  - Scroll lock: overlapping locks are refcounted, so body styles restore only
    when the last lock releases. An invalid inert selector no longer leaks
    the lock.

- **2.0.6**
  - Scroll lock: closing the menu restores the scroll offset instantly, so a host
    `scroll-behavior: smooth` no longer animates the page back from the top.

- **2.0.5**
  - Focus: Tab and Shift+Tab skip controls disabled by an enclosing fieldset.

- **2.0.4**
  - Font smoothing: the header and footer roots reset `-webkit-font-smoothing`,
    `-moz-osx-font-smoothing` and `text-rendering` to the browser default. Host body rules such
    as Tailwind's `antialiased` or Infima's font smoothing no longer change chrome text. www is
    unchanged because it sets no smoothing.
  - Site name: the text sits in an inner span that truncates with an ellipsis. The link keeps
    its full accessible name, a 0.75rem gap before the logo, and the 44px minimum.

- **2.0.3**
  - Focus: a `<summary>` nested in a closed `<details>` inside another closed `<details>` is
    skipped. Tab previously stopped on it.
  - Removed `referenceRevision` from `contract.json`. Nothing validated it.
  - Wording: the `chrome.css` header is version-neutral. The prerendered `<main>` offset
    note names `--tf-header-height`, and www's `--header-height` is documented as a www-only alias.

- **2.0.2**
  - Footer: below 640px every social link stays 44px square at normal and 200% text, inside
    the viewport and never overlapping. Six links share one row at 320px (the column gap
    shrinks to fit). At 200% text they wrap. This replaces the 2.0.1 rule that shrank links
    below 44px. At 375px and wider the layout is unchanged; at 320px icons move by up to about
    1.4px.

- **2.0.1**
  - Lint: refs are destructured from `useFoundationMenu` as top-level values, and the two
    `<img>` elements carry a `@next/next/no-img-element` suppression. Clean under Next's ESLint.
  - Focus: every Tab and Shift+Tab inside the open menu is handled and wraps, including
    from the first panel link in WebKit. `<summary>` is focusable. Content of a closed
    `<details>` is skipped.
  - Layout: the header grid uses `minmax(0, 1fr)` side columns, so the logo stays centred at
    320px with 200% text. Footer social links keep their 44px minimum (see 2.0.2).
  - Site name: at least 2.75rem square, with its text centred.
  - Docs: the canonical-only tooling note and the host adoption checklist.
