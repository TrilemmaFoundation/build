import { useEffect, useRef, useState, type RefObject } from 'react';
import Link from '@docusaurus/Link';
import { useLocation } from '@docusaurus/router';
import { useNavbarMobileSidebar, useNavbarSecondaryMenu } from '@docusaurus/theme-common/internal';
import SearchBar from '@theme/SearchBar';
import { FoundationHeader, type FoundationHeaderItem } from '../../design/FoundationHeader';
import type { FoundationLinkProps } from '../../design/FoundationLink';

const items: readonly FoundationHeaderItem[] = [
  { type: 'link', id: 'humans', label: 'Humans', href: '/docs/request-for-microproducts', activePaths: ['/docs'], placement: 'left' },
  { type: 'link', id: 'agents', label: 'Agents', href: '/agents', placement: 'left' },
  { type: 'link', id: 'templates', label: 'Templates', href: '/templates', placement: 'right' },
  { type: 'link', id: 'showcase', label: 'Showcase', href: '/showcase', placement: 'right' },
];

// The mobile menu is the only overlay, so the page and footer go inert while it is open.
const INERT_TARGETS = ['.main-wrapper', '.foundation-footer'];

// Set when a mobile menu link starts a route change; the new page's <main> takes focus.
let focusMainAfterRoute = false;

// A link to the current page does not change the route, so it must not leave the flag set.
function leavesCurrentPage(href: string) {
  return new URL(href, window.location.href).pathname !== window.location.pathname;
}

function HeaderLink({ href, onClick, ...props }: FoundationLinkProps) {
  return (
    <Link
      {...props}
      to={href}
      onClick={(event) => {
        // Only mobile menu links receive onClick; desktop links are plain router links.
        if (onClick && leavesCurrentPage(href)) focusMainAfterRoute = true;
        onClick?.(event);
      }}
    />
  );
}

// The search plugin refocuses its input when the first index load ends, even if the user has
// moved on. It adds its wrapper span and calls focus() in one synchronous run, so a focus that
// arrives before the span exists is the user's own, and one that arrives with it, after focus
// left, is the plugin's.
function useStaleRefocusGuard(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = ref.current;
    const container = root?.querySelector('.navbar__search');
    if (!root || !container) return undefined;
    const ours = (target: EventTarget | null): target is HTMLInputElement =>
      target instanceof HTMLInputElement && root.contains(target);
    const loaded = () => container.querySelector(':scope > span') !== null;
    let stale = false;
    const onFocusOut = (event: FocusEvent) => {
      // A window switch keeps the input as the active element, so it does not count.
      if (ours(event.target) && !loaded() && document.activeElement !== event.target) stale = true;
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!ours(event.target)) return;
      const pluginRefocus = stale && loaded();
      stale = false;
      if (!pluginRefocus) return;
      if (event.relatedTarget instanceof HTMLElement) event.relatedTarget.focus({ preventScroll: true });
      else event.target.blur();
    };
    // Runs after the plugin's synchronous focus() call. If that did nothing (the menu had
    // closed), forget the earlier departure so a later focus is not undone.
    const observer = new MutationObserver(() => {
      if (loaded() && !ours(document.activeElement)) stale = false;
    });
    observer.observe(container, { childList: true });
    window.addEventListener('focusout', onFocusOut);
    window.addEventListener('focusin', onFocusIn);
    return () => {
      observer.disconnect();
      window.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('focusin', onFocusIn);
    };
  }, [ref]);
}

function HeaderSearch() {
  const ref = useRef<HTMLDivElement>(null);
  useStaleRefocusGuard(ref);
  // Search results are not links, so the shared menu does not know they leave the page. Click a
  // hidden one first: the menu then closes, and unlocks scrolling, before the plugin navigates.
  const leaving = useRef<HTMLAnchorElement>(null);
  return (
    <div
      ref={ref}
      className="build-search"
      // Pressing the clear button must not blur the input: the blur closes the results and
      // moves or hides the button before the click lands.
      onMouseDownCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('.navbar__search > button')) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('[role="option"]')) leaving.current?.click();
      }}
      // Capture runs before the plugin closes its results, so an Escape that closes
      // them does not also close the shared menu.
      onKeyDownCapture={(event) => {
        if (!(event.target instanceof HTMLInputElement) || event.target.getAttribute('aria-expanded') !== 'true') return;
        if (event.key === 'Escape') event.preventDefault();
        // The plugin also opens a result from the keyboard: on Enter the selected one, or else the
        // top one; on an unmodified Tab only the selected one.
        const opens = event.key === 'Enter' ? '[role="option"]'
          : event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey ? '[role="option"][aria-selected="true"]'
          : null;
        if (opens && event.currentTarget.querySelector(opens)) leaving.current?.click();
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          // Use browser geometry; the plugin overcounts the panel padding.
          event.currentTarget.querySelector('[role="option"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
        if (event.key !== 'Escape' || !(event.target instanceof HTMLInputElement)) return;
        // The plugin blurs on close and opens on native focus. Restore focus
        // without reopening; subsequent user focus keeps the native behavior.
        const input = event.target;
        const keepClosed = (focusEvent: FocusEvent) => focusEvent.stopImmediatePropagation();
        input.addEventListener('focus', keepClosed, true);
        input.focus({ preventScroll: true });
        input.removeEventListener('focus', keepClosed, true);
      }}
    >
      <SearchBar />
      <a ref={leaving} href="#search-result" hidden onClick={(event) => event.preventDefault()} />
    </div>
  );
}

// Docusaurus fills the docs sidebar only on mobile widths; elsewhere there is nothing to show.
// A button (not <details>) keeps the menu's focus trap in step with the DOM: the trap's
// focusable list does not include summary elements.
function PagesDisclosure() {
  const { content } = useNavbarSecondaryMenu();
  const [open, setOpen] = useState(false);
  if (!content) return null;
  return (
    <div
      className="build-pages"
      // Capture phase: the link navigates during its own click handler, before a bubbling
      // listener here could compare against the current page.
      onClickCapture={event => {
        const href = event.target instanceof Element ? event.target.closest('a[href]')?.getAttribute('href') : null;
        if (href && leavesCurrentPage(href)) focusMainAfterRoute = true;
      }}
    >
      <button type="button" className="build-pages-toggle" aria-expanded={open} aria-controls="build-pages-list" onClick={() => setOpen(current => !current)}>
        Pages
      </button>
      <div id="build-pages-list" hidden={!open}>{content}</div>
    </div>
  );
}

const extraActions = (
  <>
    <HeaderSearch />
    <PagesDisclosure />
  </>
);

export default function Navbar() {
  const { pathname } = useLocation();

  // Docusaurus's sidebar links toggle its mobile sidebar, which this site never shows. While it
  // counts as open, Docusaurus swallows the next Back press, so close it again at once.
  const { shown, toggle } = useNavbarMobileSidebar();
  useEffect(() => {
    if (shown) toggle();
  }, [shown, toggle]);

  // A mobile menu link or Pages link starts a route change; the new page's <main> takes focus.
  // Docusaurus can keep the old page mounted while the next one loads, and the menu's inert lock
  // lifts a frame or two later, so retry for a short time.
  useEffect(() => {
    if (!focusMainAfterRoute) return undefined;
    focusMainAfterRoute = false;
    let frame = 0;
    let frames = 0;
    const focusMain = () => {
      const main = document.querySelector<HTMLElement>('main');
      if (main && !main.closest('[inert]')) {
        main.tabIndex = -1;
        main.focus({ preventScroll: true });
      } else if (frames++ < 120) {
        frame = requestAnimationFrame(focusMain);
      }
    };
    frame = requestAnimationFrame(focusMain);
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  // The header is fixed, so this .navbar wrapper holds its height in the page flow.
  // Docusaurus's TOC reads the .navbar element for its anchor offset.
  return (
    <div className="navbar">
      <FoundationHeader
        items={items}
        currentPath={pathname}
        homeHref="https://www.trilemma.foundation"
        siteName="Build Trilemma"
        siteHref="/"
        LinkComponent={HeaderLink}
        extraActions={extraActions}
        inertTargets={INERT_TARGETS}
      />
    </div>
  );
}
