import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

const DESKTOP_BREAKPOINT = 1024;
const DEFAULT_SCROLL_CONTAINER = "page-scroll-container";
const NO_INERT_TARGETS: readonly string[] = [];
const HOST_DIALOG = '[role="dialog"], [aria-modal="true"], dialog[open]';
const MENU_FOCUSABLE =
  'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])';
const ACTIVE_DESKTOP_ITEM =
  'nav[aria-label="Primary"] [aria-current="page"], nav[aria-label="Primary actions"] [aria-current="page"]';
const BODY_KEYS = ["overflow", "position", "top", "width"] as const;

export interface FoundationMenuOptions {
  /** Current pathname. A change closes an open menu. */
  currentPath: string;
  onMenuChange?: (open: boolean) => void;
  /** Element whose overflow is locked while the menu is open. Defaults to #page-scroll-container. */
  scrollContainerId?: string;
  /** CSS selectors marked inert while the menu is open. Prior state is restored exactly. */
  inertTargets?: readonly string[];
}

export interface FoundationMenu {
  open: boolean;
  headerRef: RefObject<HTMLElement | null>;
  menuRef: RefObject<HTMLElement | null>;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  firstLinkRef: RefObject<HTMLAnchorElement | null>;
  logoRef: RefObject<HTMLAnchorElement | null>;
  toggle: () => void;
  /**
   * Closes the menu when a mobile link is used, before the host router or the
   * browser leaves the page, so the offset saved for Back is the reader's own.
   * Focus moves to the trigger only for new-tab links.
   */
  handleNavigate: (opensNewTab: boolean) => void;
}

export interface ScrollLockOptions {
  scrollContainerId?: string;
  inertTargets?: readonly string[];
}

/** Nearest element for a DOM node, or null for non-element targets. */
function elementOf(node: EventTarget | null): Element | null {
  if (node instanceof Element) {
    return node;
  }
  return node instanceof Node ? node.parentElement : null;
}

/**
 * True when the node sits inside a host-owned dialog. A dialog that contains the
 * header itself is not treated as host-owned.
 */
function isInHostDialog(
  node: EventTarget | null,
  header: HTMLElement | null,
): boolean {
  const dialog = elementOf(node)?.closest(HOST_DIALOG) ?? null;
  return dialog !== null && !(header !== null && dialog.contains(header));
}

function isUsableFocusable(element: HTMLElement): boolean {
  if (element.matches("[disabled], :disabled")) {
    return false;
  }
  if (element instanceof HTMLInputElement && element.type === "hidden") {
    return false;
  }
  if (element.closest("[hidden]") !== null) {
    return false;
  }
  return !isInsideClosedDetails(element);
}

/**
 * True when any closed <details> ancestor hides the element. A <summary> is shown only by
 * its own details, so it is hidden when any closed details above its own parent is closed.
 */
function isInsideClosedDetails(element: HTMLElement): boolean {
  for (
    let details = element.closest("details:not([open])");
    details !== null;
    details = details.parentElement?.closest("details:not([open])") ?? null
  ) {
    if (!(element.tagName === "SUMMARY" && element.parentElement === details)) {
      return true;
    }
  }
  return false;
}

function focusablesWithin(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(MENU_FOCUSABLE),
  ).filter(isUsableFocusable);
}

interface ScrollLockSession {
  count: number;
  previousBody: Record<(typeof BODY_KEYS)[number], string>;
  scrollY: number;
  lockedPath: string;
  containers: Map<HTMLElement, string>;
  inerted: Map<HTMLElement, boolean>;
}

let activeScrollLock: ScrollLockSession | null = null;

function acquireScrollLock(
  scrollContainerId: string,
  inertKey: string,
  lockedPath: string,
): ScrollLockSession {
  // Resolve everything that can throw (inert selectors) before mutating
  // the session or the DOM, so a bad selector leaks no lock.
  const container = document.getElementById(scrollContainerId);
  const inertElements = inertKey
    .split("\n")
    .filter((selector) => selector !== "")
    .flatMap((selector) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)),
    );

  if (!activeScrollLock) {
    const body = document.body;
    activeScrollLock = {
      count: 0,
      previousBody: {
        overflow: body.style.overflow,
        position: body.style.position,
        top: body.style.top,
        width: body.style.width,
      },
      scrollY: window.scrollY,
      lockedPath,
      containers: new Map(),
      inerted: new Map(),
    };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${activeScrollLock.scrollY}px`;
    body.style.width = "100%";
  }

  const session = activeScrollLock;
  session.count += 1;

  if (container && !session.containers.has(container)) {
    session.containers.set(container, container.style.overflow);
    container.style.overflow = "hidden";
  }

  for (const element of inertElements) {
    if (!session.inerted.has(element)) {
      session.inerted.set(element, element.hasAttribute("inert"));
    }
    element.setAttribute("inert", "");
  }

  return session;
}

function releaseScrollLock(
  session: ScrollLockSession,
  currentPath: string,
): void {
  session.count -= 1;
  if (session.count > 0 || activeScrollLock !== session) {
    return;
  }
  activeScrollLock = null;

  const body = document.body;
  for (const key of BODY_KEYS) {
    body.style[key] = session.previousBody[key];
  }
  for (const [container, previousOverflow] of session.containers) {
    container.style.overflow = previousOverflow;
  }
  for (const [element, wasInert] of session.inerted) {
    if (!wasInert) {
      element.removeAttribute("inert");
    }
  }
  if (currentPath === session.lockedPath) {
    // Instant: a host `scroll-behavior: smooth` would animate back from the top.
    window.scrollTo({
      left: 0,
      top: session.scrollY,
      behavior: "instant",
    });
  }
}

/**
 * Takes back the offset restored for Back, before it is drawn, if the router has
 * already left the page. iOS Safari scrolls in another process: once drawn, the old
 * offset can be reported back after the host's scroll to top and undo it. A router
 * that changes the address later is left alone, as Back still needs the offset.
 */
function returnToTopIfRouteChanged(): void {
  const { scrollY } = window;
  const { pathname } = window.location;
  window.requestAnimationFrame(() => {
    if (window.location.pathname !== pathname && window.scrollY === scrollY) {
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    }
  });
}

/**
 * Locks body scroll while open. Prior inline body styles are saved and restored
 * exactly, and values the hook did not set are never cleared. The offset is kept
 * with position:fixed and restored on unlock, unless the path changed while locked
 * (browser Back/Forward). Overlapping
 * locks are refcounted: styles are restored only when the last lock releases.
 */
export function useFoundationScrollLock(
  isLocked: boolean,
  currentPath: string,
  {
    scrollContainerId = DEFAULT_SCROLL_CONTAINER,
    inertTargets = NO_INERT_TARGETS,
  }: ScrollLockOptions = {},
): void {
  const pathRef = useRef(currentPath);
  // Commit the path before passive cleanups so an unlock triggered by a route
  // change sees the new path and skips restoring the previous page's offset.
  useLayoutEffect(() => {
    pathRef.current = currentPath;
  }, [currentPath]);

  const inertKey = inertTargets.join("\n");

  useEffect(() => {
    if (!isLocked) {
      return undefined;
    }
    const session = acquireScrollLock(
      scrollContainerId,
      inertKey,
      pathRef.current,
    );

    return () => releaseScrollLock(session, pathRef.current);
  }, [isLocked, scrollContainerId, inertKey]);
}

export function useFoundationMenu({
  currentPath,
  onMenuChange,
  scrollContainerId,
  inertTargets,
}: FoundationMenuOptions): FoundationMenu {
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const logoRef = useRef<HTMLAnchorElement>(null);
  const desktopRef = useRef<boolean | null>(null);
  const lastPathRef = useRef(currentPath);

  useFoundationScrollLock(open, currentPath, {
    scrollContainerId,
    inertTargets,
  });

  useEffect(() => {
    onMenuChange?.(open);
  }, [open, onMenuChange]);

  const closeAndRestoreFocus = useCallback(() => {
    setOpen(false);
    if (!isInHostDialog(document.activeElement, headerRef.current)) {
      menuButtonRef.current?.focus();
    }
  }, []);

  const toggle = useCallback(() => {
    setOpen((current) => !current);
  }, []);

  const handleNavigate = useCallback((opensNewTab: boolean) => {
    // Synchronous: a client router calls pushState later in this same click, and
    // the browser saves the scroll offset for Back at that moment. While the body
    // is still position:fixed that offset is 0.
    flushSync(() => setOpen(false));
    if (opensNewTab) {
      menuButtonRef.current?.focus();
      return;
    }
    returnToTopIfRouteChanged();
  }, []);

  useEffect(() => {
    if (open) {
      firstLinkRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (lastPathRef.current !== currentPath) {
      lastPathRef.current = currentPath;
      setOpen(false);
    }
  }, [currentPath]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!open || !(target instanceof Node)) {
        return;
      }
      if (
        menuRef.current?.contains(target) ||
        menuButtonRef.current?.contains(target)
      ) {
        return;
      }
      if (isInHostDialog(target, headerRef.current)) {
        return;
      }
      closeAndRestoreFocus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [closeAndRestoreFocus, open]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (
          !open ||
          event.defaultPrevented ||
          isInHostDialog(event.target, headerRef.current)
        ) {
          return;
        }
        event.preventDefault();
        closeAndRestoreFocus();
        return;
      }

      if (!open || event.key !== "Tab") {
        return;
      }
      if (isInHostDialog(document.activeElement, headerRef.current)) {
        return;
      }

      // Every Tab and Shift+Tab inside the open menu is handled here, because WebKit
      // does not move focus to buttons natively. Focus moves one step through the menu
      // button and the panel controls, in DOM order, and wraps at both ends.
      event.preventDefault();
      const focusable = [
        ...(menuButtonRef.current ? [menuButtonRef.current] : []),
        ...(menuRef.current ? focusablesWithin(menuRef.current) : []),
      ];
      if (focusable.length === 0) {
        return;
      }
      const current = focusable.indexOf(document.activeElement as HTMLElement);
      let next: number;
      if (current === -1) {
        next = event.shiftKey ? focusable.length - 1 : 0;
      } else {
        const step = event.shiftKey ? -1 : 1;
        next = (current + step + focusable.length) % focusable.length;
      }
      focusable[next].focus();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closeAndRestoreFocus, open]);

  useEffect(() => {
    const handleResize = () => {
      const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT;
      const previous = desktopRef.current;
      desktopRef.current = isDesktop;

      if (previous === null || previous === isDesktop) {
        return;
      }

      if (isDesktop && open) {
        setOpen(false);
        const activeItem =
          headerRef.current?.querySelector<HTMLElement>(ACTIVE_DESKTOP_ITEM);
        (activeItem ?? logoRef.current)?.focus();
      }
    };

    desktopRef.current = window.innerWidth >= DESKTOP_BREAKPOINT;
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [open]);

  return {
    open,
    headerRef,
    menuRef,
    menuButtonRef,
    firstLinkRef,
    logoRef,
    toggle,
    handleNavigate,
  };
}
