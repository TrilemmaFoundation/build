import { useEffect, useState } from 'react';
import Link from '@docusaurus/Link';
import { useLocation } from '@docusaurus/router';
import { useNavbarSecondaryMenu } from '@docusaurus/theme-common/internal';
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

function HeaderSearch() {
  return (
    <div
      className="build-search"
      // Capture runs before the plugin closes its results, so an Escape that closes
      // them does not also close the shared menu.
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && event.target instanceof HTMLInputElement && event.target.getAttribute('aria-expanded') === 'true') {
          event.preventDefault();
        }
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
    </div>
  );
}

// Docusaurus fills the docs sidebar only on mobile widths; elsewhere there is nothing to show.
// A button (not <details>) keeps the menu's focus trap in step with the DOM: the trap's
// focusable list does not include summary elements.
// The open state is owned by Navbar: the header remounts its extras when the row and the menu swap.
function PagesDisclosure({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { content } = useNavbarSecondaryMenu();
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
      <button type="button" className="build-pages-toggle" aria-expanded={open} aria-controls="build-pages-list" onClick={onToggle}>
        Pages
      </button>
      <div id="build-pages-list" hidden={!open}>{content}</div>
    </div>
  );
}

export default function Navbar() {
  const { pathname } = useLocation();
  const [pagesOpen, setPagesOpen] = useState(false);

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
        extraActions={(
          <>
            <HeaderSearch />
            <PagesDisclosure open={pagesOpen} onToggle={() => setPagesOpen(current => !current)} />
          </>
        )}
        inertTargets={INERT_TARGETS}
      />
    </div>
  );
}
