import type { ComponentType, MouseEventHandler, ReactNode, Ref } from "react";

/** Props a host router link receives. `href` is always a string. */
export interface FoundationLinkProps {
  href: string;
  className?: string;
  children?: ReactNode;
  "aria-current"?: "page";
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  tabIndex?: number;
  ref?: Ref<HTMLAnchorElement>;
}

/** Host router link (for example React Router's Link) used for internal hrefs. */
export type FoundationLinkComponent = ComponentType<FoundationLinkProps>;

interface FoundationAnchorProps extends FoundationLinkProps {
  newTab?: boolean;
  LinkComponent?: FoundationLinkComponent;
}

const ABSOLUTE_HREF = /^([a-z][a-z\d+.-]*:|\/\/)/i;

export function isInternalHref(href: string): boolean {
  return !ABSOLUTE_HREF.test(href);
}

/**
 * Renders one link. New-tab links always use a plain anchor with a visually
 * hidden cue. Internal hrefs use the host's LinkComponent when provided;
 * anything else is a plain anchor.
 */
export function FoundationAnchor({
  href,
  newTab = false,
  LinkComponent,
  children,
  ...props
}: FoundationAnchorProps) {
  if (newTab) {
    return (
      <a {...props} href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <span className="foundation-sr-only"> (opens in a new tab)</span>
      </a>
    );
  }

  if (LinkComponent && isInternalHref(href)) {
    return (
      <LinkComponent {...props} href={href}>
        {children}
      </LinkComponent>
    );
  }

  return (
    <a {...props} href={href}>
      {children}
    </a>
  );
}
