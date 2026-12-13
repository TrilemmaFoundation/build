import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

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
   * Closes the menu after a mobile link is used. Focus moves to the trigger only
   * for new-tab links. When changesRoute is true and the menu was open, the scroll
   * offset is not restored, so an async router can move the page without a jump.
   */
  handleNavigate: (opensNewTab: boolean, changesRoute: boolean) => void;
}

export interface ScrollLockOptions {
  scrollContainerId?: string;
  inertTargets?: readonly string[];
  /** When set to true before unlock, the locked offset is not restored. Reset on unlock. */
  skipRestoreRef?: RefObject<boolean>;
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

/**
 * Locks body scroll while open. Prior inline body styles are saved and restored
 * exactly, and values the hook did not set are never cleared. The offset is kept
 * with position:fixed and restored on unlock, unless the path changed while locked
 * (browser Back/Forward) or the caller asked to skip the restore.
 */
export function useFoundationScrollLock(
  isLocked: boolean,
  currentPath: string,
  {
    scrollContainerId = DEFAULT_SCROLL_CONTAINER,
    inertTargets = NO_INERT_TARGETS,
    skipRestoreRef,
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
    const body = document.body;
    const container = document.getElementById(scrollContainerId);
    const previousBody = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    const previousContainerOverflow = container?.style.overflow ?? "";
    const inerted = inertKey
      .split("\n")
      .filter((selector) => selector !== "")
      .flatMap((selector) =>
        Array.from(document.querySelectorAll<HTMLElement>(selector)),
      )
      .map((element) => ({
        element,
        wasInert: element.hasAttribute("inert"),
      }));

    const lockedPath = pathRef.current;
    const scrollY = window.scrollY;
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    if (container) {
      container.style.overflow = "hidden";
    }
    for (const { element } of inerted) {
      element.setAttribute("inert", "");
    }

    return () => {
      for (const key of BODY_KEYS) {
        body.style[key] = previousBody[key];
      }
      if (container) {
        container.style.overflow = previousContainerOverflow;
      }
      for (const { element, wasInert } of inerted) {
        if (!wasInert) {
          element.removeAttribute("inert");
        }
      }
      const skip = skipRestoreRef?.current === true;
      if (skipRestoreRef) {
        skipRestoreRef.current = false;
      }
      if (!skip && pathRef.current === lockedPath) {
        // Instant: a host `scroll-behavior: smooth` would animate back from the top.
        window.scrollTo({ left: 0, top: scrollY, behavior: "instant" });
      }
    };
  }, [isLocked, scrollContainerId, inertKey, skipRestoreRef]);
}

/**
 * True when the desktop row is laid out. chrome.css decides it with a container query on the bar,
 * so this reads the computed display of the row instead of repeating the width threshold.
 */
export function isDesktopLayout(header: HTMLElement | null): boolean {
  const actions = header?.querySelector<HTMLElement>(
    ".foundation-nav--actions",
  );
  return actions ? window.getComputedStyle(actions).display !== "none" : true;
}

/** The bar, the query container for the desktop row, or null when there is no header. */
export function headerBar(header: HTMLElement | null): HTMLElement | null {
  return header?.querySelector<HTMLElement>(".foundation-header-bar") ?? null;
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
  const skipRestoreRef = useRef(false);

  useFoundationScrollLock(open, currentPath, {
    scrollContainerId,
    inertTargets,
    skipRestoreRef,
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

  const handleNavigate = useCallback(
    (opensNewTab: boolean, changesRoute: boolean) => {
      if (open && changesRoute && !opensNewTab) {
        skipRestoreRef.current = true;
      }
      setOpen(false);
      if (opensNewTab) {
        menuButtonRef.current?.focus();
      }
    },
    [open],
  );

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
    // Runs on window resize, and when the header's size changes: the desktop row also depends on
    // the root font size, which changes neither the viewport nor a window resize event.
    const checkLayout = () => {
      const isDesktop = isDesktopLayout(headerRef.current);
      const previous = desktopRef.current;
      desktopRef.current = isDesktop;

      if (previous === null || previous === isDesktop) {
        return;
      }

      if (isDesktop && open) {
        setOpen(false);
        // Focus stays where it is when a host dialog holds it, as it does for Escape and outside clicks.
        if (!isInHostDialog(document.activeElement, headerRef.current)) {
          const activeItem =
            headerRef.current?.querySelector<HTMLElement>(ACTIVE_DESKTOP_ITEM);
          (activeItem ?? logoRef.current)?.focus();
        }
      }
    };

    const header = headerRef.current;
    desktopRef.current = isDesktopLayout(header);
    window.addEventListener("resize", checkLayout);
    const observer =
      typeof ResizeObserver === "undefined" || !header
        ? null
        : new ResizeObserver(checkLayout);
    // The bar is the query container, so its size is what changes the row.
    const bar = headerBar(header) ?? header;
    if (bar) observer?.observe(bar);
    return () => {
      window.removeEventListener("resize", checkLayout);
      observer?.disconnect();
    };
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
