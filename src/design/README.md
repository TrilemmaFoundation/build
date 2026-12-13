# Foundation design contract — 3.0.0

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
      `scripts/check-brand.mjs` (`npm run check:brand`) is advisory in 3.0.0;
   4. `node scripts/sync-design.mjs --to <repo> [<repo> ...]` (refuses the canonical repo);
   5. in each target run `npm run check:design`, then open one PR per repository.

## Files

| File | Purpose |
| --- | --- |
| `FoundationHeader.tsx` | Fixed header, desktop navigation, mobile panel, optional site name and extra actions |
| `FoundationFooter.tsx` | Footer: logo, social links, disclosure, copyright, legal links |
| `FoundationLink.tsx` | Link contract and the new-tab cue shared by header and footer |
| `useFoundationMenu.ts` | Menu state, focus, dialogs, scroll lock, inert targets (internal API, exported for tests) |
| `chrome.css` | Plain CSS for both components. Unlayered. Semantic tokens only, no shadows. Import after `tokens.css` |
| `tokens.css` | Brand v1.3 raw, semantic and dark-scope tokens, the `@font-face` rules, `--tf-chrome-z`, and the deprecated alias bridge |
| `navigation.json` | Header items (www), social links, legal links, disclosure, origins |
| `assets/` | Brand logos, fonts and social icons, served from `/foundation/` (see Assets) |
| `contract.json` | Version, canonical repository, SHA-256 per file |

## Props

```tsx
<FoundationHeader
  items={items}              // { type: "link" | "cta", id, label, href, newTab?, activePaths?, placement: "left" | "right", variant?: "secondary" | "primary" }
  currentPath={pathname}     // drives aria-current; a change closes the mobile menu
  homeHref="/"               // www: "/"; subdomains: the Foundation origin
  siteName="Data"            // subdomains only; bold link at the start of the header
  siteHref="/"               // optional; defaults to homeHref
  extraActions={<Search />}  // optional; rendered in one slot at a time (see Extra actions)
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
- **Container queries** (Chrome 105+, Safari 16+, Firefox 110+) for the header's desktop row.
- **Global CSS** imports `tokens.css`, then `chrome.css`. `design.config.json` names the host's
  global CSS files (`hostStyles`); the checker asserts that order there.
- **Hide the host's own navbar and drawer.** Docusaurus and other hosts with their own top navbar
  or mobile drawer must hide them where this header renders; otherwise two headers stack.
- **Fonts:** the contract ships them. `tokens.css` declares Poppins 600/700 and Inter 400/500/600
  with `font-display: swap`, loading `/foundation/fonts/*.woff2`. Hosts do not load their own
  display or body fonts, and chrome text uses `--tf-font-body`. Hosts still set their body font
  to `var(--tf-font-body)` and their headings to `var(--tf-font-display)`.
- **Coverage:** hosts exclude `src/design/` from their own coverage. It is vendored and tested
  upstream (`src/__tests__/design` in website_v2, branch coverage about 97%).

## Layout and offsets

- The header is `position: fixed`, 3.5rem high (4rem from 640px), and stacks at `--tf-chrome-z`
  (50). It is not sticky. The logo stays centred at any text size: the side columns shrink
  (`minmax(0, 1fr)`) instead of pushing it off centre.
- Pages offset their content by the measured header height. The header publishes it as
  `--foundation-shell-height` on `<html>` (ResizeObserver, removed on unmount). Use:

  ```css
  padding-top: var(--foundation-shell-height, var(--tf-header-height));
  ```

  Server output has no measured height, so prerendered pages use `--tf-header-height`.
  With JavaScript off the header is in flow and `--tf-header-height` is 0 (see below), so the
  same offsets add no space.

- The site name and the primary links share one flex container in a single grid cell. Long
  labels wrap within that cell, so they cannot overlap each other or the site name, but a second
  row can extend below the 3.5rem/4rem bar. Keep subdomain link labels short. The desktop row
  must fit on one line, so it has a width threshold (see Desktop row).
  The site name is at least 2.75rem (44px) high and wide. It wraps by whole word and never breaks
  inside a word. It is clamped to three lines, which fit the bar at every text size. A word wider
  than the box, and any text past the third line, end in an ellipsis. The name never extends
  outside the bar, keeps a gap before the logo (0.75rem on wider screens, 12px on phones), and is
  the link's text, so screen readers get the full name. The menu button is a fixed 44px on every
  pointer, so it does not grow with text size.

  Phones (320, 360 and 390px). The bar padding is 16px and the gap is 12px, both fixed in pixels,
  so 200% text widens the name, not the space around it. The wordmark is 25px high, about 124px
  wide, above the brand's 120px minimum. Measured in headless Chromium on fine and coarse
  pointers, with identical results:
  - At 100% text, "Talent Trilemma", "Build Trilemma", "Data", "Jobs" and "2026" read in full. The
    two-word names wrap to two lines. The bar is 56px high and the menu is 44px and clear of the
    logo. "Trilemma Breakthrough" wraps by word; at 320px and 360px its word "Breakthrough" is wider
    than the box and ends in an ellipsis.
  - At 200% text the bar is 112px high, the gap is 12px and the menu is 44px. "2026" reads in full
    at 320px (name box 68px, gap 14px), 360px and 390px. "Talent Trilemma", "Build Trilemma" and
    "Trilemma Breakthrough" stay inside the bar. Their name boxes are 70px wide at 320px, 90px at
    360px and 98px at 390px. A word wider than the box is ellipsized.
  - WCAG 1.4.4 (Resize text) deviation: at 200% text on phones 390px wide and narrower, a long site
    name is ellipsized, so the visible name is incomplete. The full name stays the link's text and
    accessible name. Hosts that need the name readable at 200% text on those phones should use a
    short site name (one that reads in full, such as "2026"), or leave the site name off.

- **Desktop row.** The site name, the primary links, the extra actions and the CTAs are one row.
  The menu button replaces the row while the bar is narrower than `70rem` (a container query on
  `.foundation-header-bar` in `chrome.css`). The row's text, gaps and paddings are rem, so the
  threshold moves with the root font size. The bar's content width is 976px at 1024 to 1279px
  and 1232px from 1280px at 100% text, so the row shows from 1280px. At 125% it is 964px to
  1279px and 1220px to 1535px (menu), and 1476px from 1536px (row). Measured budget at the row's
  first width: 537px per side at 100% (1280px) and 639px per side at 125% (1536px). Four left
  links with the site name `Data` need 473px at 100% and 557px at 125%. A 21-character site name
  with four left links needs about 630px at 100% and does not fit. With three links it fits. The
  checker (`scripts/check-header-overlap.mjs`) gates the real host configs and two composites
  of real labels, so a host with a longer name or more links must shorten labels first.
  Threshold checks: at 62rem the gate passes unchanged (every reachable bar width lands on the same
  side as at 70rem). At 74rem the row never shows at 125% text at 1536px (the bar is 1476px), and
  the gate fails on all ten configs there.
  Ceiling: the bar's widest width is 1536px less 3rem of padding, so above about 131% text the row
  needs more than that at every width, and the menu is used at any width.
  The mobile panel is a direct child of the header, outside the bar. The bar is a size container, and
  a container makes fixed descendants relative to itself in some engines, so the panel must not sit
  inside it. The header sets `data-row` (desktop or menu), and CSS hides the panel in the desktop row.
  In the open panel, CTAs span the panel below 640px. From 640px they size to their content (at most
  22rem), start at the links' left edge, and keep the 44px height. Panel CTA text wraps, unlike the
  desktop CTAs, and their padding is rem like the links', so labels stay inside their buttons and
  line up with the links at 200% text.

## Footer

The footer is dark whatever the host theme: ink surface, paper text, mist secondary text,
periwinkle links, a gold Label above the registered office, the white logo, and line-dark
hairlines. Its focus ring is gold. Each social link is a 2.75rem (44px) square target. Below 640px the six links share one row
when they fit (320px with normal text, where the column gap shrinks to about 5px). When text
is enlarged they wrap onto more rows, centred, and stay inside the container. At 640px and
wider they sit in a wrapping flex row.

## Prerendered and no-JavaScript output

- The prerendered header (`/` and `/donate`) is the same fixed header as the hydrated one: the
  menu button and the hidden mobile panel are included, so JavaScript users see no change at
  hydration. Prerendered `<main>` elements offset their content by `--tf-header-height`. www's
  `PageLayout` uses its own `--header-height` alias, defined in `src/index.css` as
  `var(--tf-header-height)`. That alias is www-only and not part of the contract; hosts use
  `--foundation-shell-height` or `--tf-header-height`.
- The link row is inside `<noscript>` in the header. Scripts never render it, so it appears only
  with JavaScript off. With JavaScript off, the noscript styles make the header static, hide the
  inner row (the logo, the links and the menu button) and the panel, and set `--tf-header-height`
  to 0 so offsets add no space. No menu button is shown at any width with JavaScript off, so the
  noscript row is the navigation at every width. The row holds the site name (subdomains) and every
  header item. `extraActions` need script and are not in the row.
- `e2e/no-script-navigation.spec.ts` checks reachability at 390px with JavaScript off, and that
  the prerendered header is fixed with no fallback row while scripts are blocked.

## Extra actions

`extraActions` renders in one slot at a time, never both: the desktop action group while the desktop
row is shown (see Desktop row), otherwise the mobile panel. The first render and server output use
the desktop group. After mount, the header re-checks the row on window resize and when the bar's size changes (a
ResizeObserver on `.foundation-header-bar`, the query container, where available), and moves the
node. A move unmounts and remounts the node, so its own state (typed text, open panels, focus) is
lost. A control with focus inside the extras loses focus on a move, and the header does not put it
back. Keep that state in the host, above the header (in a provider or a parent component), and
never only inside the extras.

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
  link that changes the route skips the restore, so async routers (Next App Router) do not jump.
- The menu closes on route change and when the desktop row appears, moving focus to the
  active desktop link (or the logo).
- The mobile panel is `inert` while closed, and its links carry `tabIndex=-1`.

## Assets

`assets/` is served from the site root at `/foundation/`:

- `logos/trilemma-foundation-logo-dark.png` for the header (light surface), and
  `logos/trilemma-foundation-logo-white.png` for the footer (dark surface). Both are the brand
  originals, copied unchanged. The header logo is decorative: its link is named.
- `fonts/` holds the Poppins 600/700 and Inter 400/500/600 WOFF2 files with their OFL licences.
- `social/*.svg` are the footer's social icons (masks in `currentColor`).
 Hosts serve it from `public/foundation/`, or `static/foundation/` in Docusaurus.
Hosts must be served from the root: no `basePath` or `baseUrl`. Subpath hosting needs a
different asset strategy, which this contract does not provide.

## Validation

- `npm run check:design`: the embedded canonical values, `contract.json`, every file hash,
  asset copies under `public/` or `static/`, the host's `tokens.css` before `chrome.css` order,
  and, with `--peers <dirs>`, byte-for-byte peer copies of the design files and both checkers.
  This is the only check hosts must pass.
- `npm run check:brand` (`scripts/check-brand.mjs`): the brand linter. It scans the host's `src/`,
  `api/`, `index.html` and root `tailwind*`, `vite.config*`, `next.config*` and `docusaurus.config*`
  files (not `src/design/`, not tests) for retired hex values, the 2.x token names, old Tailwind
  palette keys (`amber`, `peach`, `azure`, `ghost`, `orange`), `roboto`, shadows (`box-shadow`,
  `drop-shadow`, `text-shadow`, a bare `shadow` class, `shadow-*` except `shadow-none`), gradients
  (including Tailwind 4 `bg-linear-*`, `bg-radial`, `bg-conic`), font weights 800 and 900, raw hex, and
  `rgb()`, `rgba()`, `hsl()` literals. Colour literals are not reported in the Tailwind config files,
  which hold the theme. Hash anchors such as `href="#add"` are not colours. It warns and exits 0 by
  default. A malformed `design.config.json` warns in that mode. `--strict` exits 1 when there are
  findings (2 for a malformed config). 3.1.0 makes strict the gate. Paths listed in
  `design.config.json` under `brandAllow` are skipped (an exact file, or a directory ending in `/`).
- Retired assets: `check:design` fails if `symbol.svg` or `wordmark.webp` remain under
  `public|static/foundation/`, or if a file in `logos/` or `fonts/` is not in the manifest. Host files
  elsewhere in that folder (`og.png`, host social icons) are not checked. `sync-design` removes the
  assets the host's previous manifest listed, plus the retired names, before it copies.
- Retired references: `check:design` fails on host text that names `foundation/symbol.svg` or
  `foundation/wordmark.webp` (`src`, `app`, `api`, `e2e`, `scripts`, `static`, `public`, root `*.html`,
  `vercel.json`, and the root `docusaurus`, `next` and `vite` configs). It reports each `file:line`.
  Test directories and test or spec files are skipped, as in `check:brand`. A path on another domain
  (`trilemma.foundation/symbol.svg`) does not match.
- `design.config.json` holds per-repo settings. It is not checksummed.
- `scripts/check-header-overlap.mjs` (part of `npm run check:all`): the host configs and two composites
  at 390 to 1536px, at 100% and 125% text. It checks the row or menu against the threshold, that
  nothing leaves the bar or overlaps, that the page does not overflow, 40px link heights in the row,
  and the open menu panel's geometry (left 0, the viewport's width). Its build search and talent
  account toggle are stand-ins with the hosts' sizes, not the hosts' DOM.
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
10. **Tailwind preset and theme.** A host's own preset or theme is host-owned, and the sync does not
    touch it. Map `borderRadius.button` to `var(--tf-radius-button)` and `borderRadius.card` to
    `var(--tf-radius-card)`, and set every `boxShadow` value to `none`. The shadow keys are removed
    in 3.1.
11. **Headings.** The contract ships the display face and `--tf-font-display`, but no heading rules.
    Each host applies the token to its headings: `font-family: var(--tf-font-display)` on h1 to h6,
    Poppins 700 for h1 to h3, 600 for h4 to h6. Website_v2 does this in `src/index.css`. Docusaurus,
    Next and other hosts keep control of their own heading styles.
12. **Row threshold.** The desktop row now switches at `70rem` on `.foundation-header-bar` (1280px
    at 100% text, 1536px at 125%), not at 1024px. Re-key any host CSS or tests that assume the old
    1024px switch to this threshold.
13. **Verify.** Run `npm run check:design` in the host.

## Brand and the alias bridge

Contract 3.0.0 follows the Trilemma brand v1.3. Components use the semantic names (`--tf-bg`,
`--tf-surface`, `--tf-text`, `--tf-text-muted`, `--tf-border`, `--tf-label`, `--tf-link`,
`--tf-accent`, `--tf-on-accent`, `--tf-focus`).

- **Header:** paper surface and the dark logo. Header actions are ink outlines. A header action takes
  the gold fill (indigo text) only with `variant: "primary"`, for a site whose pages have no primary
  action of their own. The current page has a 2px underline in the text colour, not a filled pill.
  Buttons are 40px tall (44px on touch).
- **Footer:** dark (see Footer).
- **One gold per page:** each page owns its single gold element, such as a landing hero's primary
  action. The header CTA is secondary unless the host opts in with `variant: "primary"`.
- **Shadows:** none. Focus is a 2px outline with a 2px offset.
- **Radius:** controls use `--tf-radius-button` (8px) and cards use `--tf-radius-card` (14px). Both
  are semantic names, not bridge aliases.
- **Control borders:** `--tf-border-control` (slate on light, mist on dark) is the boundary of an
  interactive control, which WCAG 1.4.11 asks to be 3:1. Hairlines (`--tf-border`) are too faint for
  that. The header menu button uses it.
- **Secondary buttons:** surface-agnostic. `--tf-action-secondary-foreground` and
  `--tf-action-secondary-border` are `currentColor`, so a secondary button takes the text colour of
  its surface: ink on paper, paper on navy. The hover tint is 8% of `currentColor`. **Hosts that style
  secondary buttons must use `--tf-action-secondary-border` for the border.** A host that sets its own
  border colour, or none, loses the outline on navy cards.
- **Links:** the header and footer set the hover and focus colour under their own scope, so host link
  rules (`a:hover`, `.prose a:hover`) cannot override them. The footer's `--tf-link-hover` is paper.
- **Alias bridge:** `tokens.css` still defines every 2.x name, pointed at its v1.3 role
  (`--tf-ink-black` to ink, `--tf-ghost-white` to paper, `--tf-azure-bold` to blue,
  `--tf-digital-amber` to gold, `--tf-peach-glow` to gold at 20%, `--tf-primary-navy` to navy,
  `--tf-action-secondary` to transparent with `currentColor` text and border, the other `--tf-action-*`,
  `--tf-card`, `--tf-muted` and similar names, `--tf-shadow-action` to none).
  Hosts keep rendering with these names until they migrate. The bridge block is marked deprecated
  and is removed in **3.1.0**, when hosts must use the semantic names.

## Changelog

- **3.0.0** (brand v1.3)
  - Breaking for hosts: `tokens.css` carries the v1.3 palette, type, space and radius tokens and
    the dark scope. The 2.x colours are gone; their names remain as a deprecated alias bridge
    (removed in 3.1.0).
  - Fonts: Poppins 600/700 and Inter 400/500/600 ship in `assets/fonts/` with their OFL licences.
    Hosts stop loading Roboto. The contract ships the fonts and the `--tf-font-body` and
    `--tf-font-display` tokens. It does not style headings: each host applies `--tf-font-display`
    to its own headings (see Adopting in a host).
  - Logos: the header uses `logos/trilemma-foundation-logo-dark.png` and the footer uses
    `logos/trilemma-foundation-logo-white.png`. `symbol.svg` and `wordmark.webp` are removed.
  - Header: paper surface, ink outline CTAs (gold only on opt-in `variant: "primary"`), a 2px
    underline for the current page, 8px radius, 40px targets (44px on touch).
  - Footer: dark (ink surface, paper text, mist secondary text, periwinkle links, gold Label,
    white logo, line-dark hairlines, gold focus).
  - No shadows: `--foundation-shadow` and the box-shadow focus rings are removed. Focus is an
    outline.
  - Header site name and phones: a long site name wraps by whole word and is clamped to three
    lines with an ellipsis, so it never extends outside the bar. On phones the wordmark is 25px high
    (about 124px wide), the gap before the logo is a fixed 12px, and the menu button is a fixed 44px
    on every pointer. Header height is unchanged. Layout and offsets lists the measured limits.
  - `scripts/check-brand.mjs`: the brand linter (warn by default, `--strict` to fail). Synced
    with the design checker, and `npm run check:brand` is added to the host.
  - Secondary buttons are surface-agnostic (`currentColor` text and border). New
    `--tf-border-control` for control boundaries. Header and footer link hover colours are scoped
    so host link rules cannot override them. Retired assets are removed on sync and rejected by
    the checker.
  - Header desktop row: it shows from 1280px at 100% text and from 1536px at 125% text. Below that
    the menu button and the mobile panel replace it, and the panel sits outside the bar. Panel CTAs
    span the panel below 640px and size to their content from 640px. The switch is
    a container query on the bar, so it moves with text size (above about 131% text the row never
    shows), and the extras slot follows the row (see Layout and offsets).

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
