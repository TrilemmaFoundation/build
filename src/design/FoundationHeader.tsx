import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import {
  FoundationAnchor,
  type FoundationLinkComponent,
} from "./FoundationLink";
import { useFoundationMenu } from "./useFoundationMenu";

interface FoundationItemBase {
  id: string;
  label: string;
  href: string;
  newTab?: boolean;
  /** Pathname prefixes that mark the item current. Defaults to href (none for new-tab links). */
  activePaths?: readonly string[];
  placement: "left" | "right";
}

export type FoundationHeaderItem =
  | (FoundationItemBase & { type: "link" })
  | (FoundationItemBase & { type: "cta"; variant: "primary" | "secondary" });

export interface FoundationHeaderProps {
  items: readonly FoundationHeaderItem[];
  currentPath: string;
  /** Destination of the centred symbol. Use "/" on the Foundation site, the Foundation origin elsewhere. */
  homeHref: string;
  /** Subdomains only: bold site name at the start of the header. */
  siteName?: string;
  /** Destination of siteName. Defaults to homeHref. */
  siteHref?: string;
  /**
   * Rendered once: in the desktop action group at 1024px and wider, otherwise in the
   * mobile panel. The first render (and server output) uses the desktop group. The
   * node is remounted when it moves between slots, so keep its state outside it.
   */
  extraActions?: ReactNode;
  LinkComponent?: FoundationLinkComponent;
  onMenuChange?: (open: boolean) => void;
  /** Element whose overflow is locked while the mobile menu is open. Default "page-scroll-container". */
  scrollContainerId?: string;
  /** CSS selectors made inert while the mobile menu is open. Default none. */
  inertTargets?: readonly string[];
}

type ExtraSlot = "desktop" | "mobile";

const DESKTOP_QUERY = "(min-width: 1024px)";

/* Only inside <noscript>, so it applies when JavaScript is off. The fixed bar and panel need
 * script, so the fallback row replaces them. The header goes in flow and --tf-header-height is
 * 0, so hosts' header offsets add no space. No quotes or ">" here: React escapes <style> text. */
const NOSCRIPT_CSS = [
  ":root{--tf-header-height:0px}",
  ".foundation-header{position:static;height:auto}",
  ".foundation-header-inner,.foundation-mobile{display:none}",
  ".foundation-noscript-nav{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0.25rem;padding-top:0.5rem;padding-bottom:0.5rem}",
  ".foundation-noscript-nav .foundation-site-name{margin-right:0}",
].join("");

function matchesPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

function isItemActive(item: FoundationHeaderItem, pathname: string): boolean {
  const activePaths = item.activePaths ?? (item.newTab ? [] : [item.href]);
  return activePaths.some((path) => matchesPath(pathname, path));
}

function withoutTrailingSlash(pathname: string): string {
  return pathname.replace(/(.)\/$/, "$1");
}

/**
 * True when a click inside the extra actions is about to leave this spot in this tab. Their
 * links are the host's, so they are recognised as they are clicked.
 */
function followsLink(event: MouseEvent<HTMLElement>): boolean {
  const { button, metaKey, ctrlKey, shiftKey, altKey, target } = event;
  if (event.defaultPrevented || button !== 0) {
    return false;
  }
  if (
    metaKey ||
    ctrlKey ||
    shiftKey ||
    altKey ||
    !(target instanceof Element)
  ) {
    return false;
  }
  const link = target.closest("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download")) {
    return false;
  }
  if (
    link.getAttribute("role") === "button" ||
    (link.target !== "" && link.target !== "_self")
  ) {
    return false;
  }
  // A link to this very page goes nowhere; collapsible lists use one, or "#", as a toggle.
  const here = window.location;
  if (
    link.hash !== "" ||
    link.origin !== here.origin ||
    withoutTrailingSlash(link.pathname) !== withoutTrailingSlash(here.pathname)
  ) {
    return true;
  }
  // A link the host marks as the current page also stays when only the address carries a
  // query (a tracking tag). The mark alone is not enough: a parent section may carry it.
  if (link.getAttribute("aria-current") === "page" && link.search === "") {
    return false;
  }
  return link.search !== here.search;
}

export function FoundationHeader({
  items,
  currentPath,
  homeHref,
  siteName,
  siteHref,
  extraActions,
  LinkComponent,
  onMenuChange,
  scrollContainerId,
  inertTargets,
}: FoundationHeaderProps) {
  // Refs are destructured as top-level values: the React Compiler lint rule
  // (react-hooks/refs) rejects property reads from the hook's returned object.
  const {
    open,
    toggle,
    handleNavigate,
    headerRef,
    menuRef,
    menuButtonRef,
    firstLinkRef,
    logoRef,
  } = useFoundationMenu({
    currentPath,
    onMenuChange,
    scrollContainerId,
    inertTargets,
  });
  const [extraSlot, setExtraSlot] = useState<ExtraSlot>("desktop");

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return undefined;
    }
    const query = window.matchMedia(DESKTOP_QUERY);
    const sync = () => setExtraSlot(query.matches ? "desktop" : "mobile");
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Publish the measured header height so pages can offset content by
  // var(--foundation-shell-height). Removed on unmount.
  useEffect(() => {
    // The header is mounted before its effects run, so the ref is set here.
    const header = headerRef.current as HTMLElement;
    const root = document.documentElement;
    const publish = () => {
      root.style.setProperty(
        "--foundation-shell-height",
        `${header.getBoundingClientRect().height}px`,
      );
    };
    publish();
    if (typeof ResizeObserver === "undefined") {
      return () => root.style.removeProperty("--foundation-shell-height");
    }
    const observer = new ResizeObserver(publish);
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--foundation-shell-height");
    };
  }, [headerRef]);

  const leftItems = items.filter((item) => item.placement === "left");
  const rightLinks = items.filter(
    (item) => item.placement === "right" && item.type === "link",
  );
  const rightCtas = items.filter(
    (item) => item.placement === "right" && item.type === "cta",
  );

  const renderDesktop = (item: FoundationHeaderItem) => {
    const active = isItemActive(item, currentPath);
    const className =
      item.type === "cta"
        ? `foundation-focus foundation-cta foundation-cta--${item.variant}`
        : "foundation-focus foundation-nav-link";
    return (
      <FoundationAnchor
        key={item.id}
        href={item.href}
        newTab={item.newTab}
        LinkComponent={LinkComponent}
        className={className}
        aria-current={active ? "page" : undefined}
      >
        {item.label}
      </FoundationAnchor>
    );
  };

  const logoMark = (
    // Fixed-size static asset. Hosts do not use next/image for it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/foundation/symbol.svg"
      alt=""
      width={40}
      height={40}
      className="foundation-logo-mark"
      loading="eager"
      decoding="sync"
      fetchPriority="high"
    />
  );

  return (
    <header ref={headerRef} className="foundation-header">
      <div className="foundation-container foundation-header-bar">
        <div className="foundation-header-inner">
          <div className="foundation-start">
            {siteName ? (
              <FoundationAnchor
                href={siteHref ?? homeHref}
                LinkComponent={LinkComponent}
                className="foundation-focus foundation-site-name"
              >
                <span className="foundation-site-name-text">{siteName}</span>
              </FoundationAnchor>
            ) : null}
            <nav className="foundation-nav--primary" aria-label="Primary">
              {leftItems.map(renderDesktop)}
            </nav>
          </div>

          <FoundationAnchor
            ref={logoRef}
            href={homeHref}
            LinkComponent={LinkComponent}
            aria-label="Trilemma Foundation home"
            className="foundation-focus foundation-logo"
          >
            {logoMark}
          </FoundationAnchor>

          <nav className="foundation-nav--actions" aria-label="Primary actions">
            {rightLinks.map(renderDesktop)}
            <div className="foundation-cta-group">
              {extraSlot === "desktop" ? extraActions : null}
              {rightCtas.map(renderDesktop)}
            </div>
          </nav>

          <button
            ref={menuButtonRef}
            type="button"
            onClick={toggle}
            className="foundation-focus foundation-menu-button"
            aria-label={open ? "Close Menu" : "Open Menu"}
            aria-expanded={open}
            aria-controls="mobile-navigation"
          >
            <span className="foundation-menu-icon" aria-hidden="true">
              {open ? "✕" : "☰"}
            </span>
          </button>
        </div>

        <noscript>
          <style>{NOSCRIPT_CSS}</style>
          <nav className="foundation-noscript-nav" aria-label="Primary">
            {siteName ? (
              <FoundationAnchor
                href={siteHref ?? homeHref}
                LinkComponent={LinkComponent}
                className="foundation-focus foundation-site-name"
              >
                <span className="foundation-site-name-text">{siteName}</span>
              </FoundationAnchor>
            ) : null}
            {leftItems.map(renderDesktop)}
            <FoundationAnchor
              href={homeHref}
              LinkComponent={LinkComponent}
              aria-label="Trilemma Foundation home"
              className="foundation-focus foundation-logo"
            >
              {logoMark}
            </FoundationAnchor>
            {rightLinks.map(renderDesktop)}
            {rightCtas.map(renderDesktop)}
          </nav>
        </noscript>

        <nav
          ref={menuRef}
          id="mobile-navigation"
          className="foundation-mobile"
          data-open={open ? "true" : "false"}
          aria-label="Mobile"
          aria-hidden={!open}
          inert={!open}
        >
          <div className="foundation-mobile-list">
            {items.map((item, index) => {
              const active = isItemActive(item, currentPath);
              const isCta = item.type === "cta";
              return (
                <FoundationAnchor
                  key={item.id}
                  ref={index === 0 ? firstLinkRef : undefined}
                  href={item.href}
                  newTab={item.newTab}
                  LinkComponent={LinkComponent}
                  onClick={() => handleNavigate(item.newTab === true)}
                  className={
                    isCta
                      ? `foundation-focus foundation-cta foundation-cta--${item.variant}`
                      : "foundation-focus foundation-mobile-link"
                  }
                  tabIndex={open ? 0 : -1}
                  aria-current={active ? "page" : undefined}
                >
                  {item.label}
                </FoundationAnchor>
              );
            })}
          </div>
          {extraSlot === "mobile" && extraActions ? (
            // Capture: the menu must be closed before a link's own handler or router runs.
            <div
              className="foundation-mobile-extras"
              onClickCapture={(event) => {
                if (followsLink(event)) {
                  handleNavigate(false);
                }
              }}
            >
              {extraActions}
            </div>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
