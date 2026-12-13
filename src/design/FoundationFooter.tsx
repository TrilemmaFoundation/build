import type { ComponentPropsWithoutRef } from "react";
import {
  FoundationAnchor,
  type FoundationLinkComponent,
} from "./FoundationLink";
import navigation from "./navigation.json";

export interface FoundationFooterProps
  extends ComponentPropsWithoutRef<"footer"> {
  LinkComponent?: FoundationLinkComponent;
  /**
   * True on the Foundation website itself, where legal links stay internal
   * (router navigation). Other sites resolve them against the Foundation origin.
   */
  isFoundationSite?: boolean;
}

const { disclosure, social, legal, foundationOrigin } = navigation;

export function FoundationFooter({
  LinkComponent,
  isFoundationSite = false,
  className,
  ...props
}: FoundationFooterProps) {
  const copyrightYear = new Date().getFullYear();

  return (
    <footer
      {...props}
      className={["foundation-footer", className].filter(Boolean).join(" ")}
    >
      <div className="foundation-container foundation-footer-inner">
        <div className="foundation-footer-max">
          <div className="foundation-footer-top">
            <div className="foundation-footer-brand">
              {/* Fixed-size static asset. Hosts do not use next/image for it. White logo for the dark footer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/foundation/logos/trilemma-foundation-logo-white.png"
                alt="Trilemma Foundation"
                width={1500}
                height={303}
                className="foundation-footer-logo"
                loading="lazy"
                decoding="async"
              />
            </div>

            <nav className="foundation-social" aria-label="Social Links">
              {social.map((link) => (
                <a
                  key={link.name}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.fullName}
                  className="foundation-focus foundation-social-link"
                >
                  <span className="foundation-sr-only">
                    {link.fullName} (opens in a new tab)
                  </span>
                  <span
                    aria-hidden="true"
                    data-icon={link.icon}
                    className="foundation-social-icon"
                  />
                </a>
              ))}
            </nav>
          </div>

          <div className="foundation-disclosure">
            <p className="foundation-disclosure-title">{disclosure.title}</p>
            <p className="foundation-disclosure-text">
              {disclosure.description}
            </p>
            <p className="foundation-disclosure-text">
              {disclosure.domainOwnership}
            </p>
            <address className="foundation-disclosure-address">
              <strong className="foundation-disclosure-label">
                {disclosure.registeredOfficeLabel}
              </strong>
              {disclosure.registeredOffice.map((line) => (
                <span key={line} className="foundation-disclosure-line">
                  {line}
                </span>
              ))}
            </address>
            <ul className="foundation-disclosure-list">
              {disclosure.details.map((detail) => (
                <li key={detail} className="foundation-disclosure-item">
                  {detail}
                </li>
              ))}
            </ul>
          </div>

          <div className="foundation-footer-bottom-wrap">
            <div className="foundation-footer-bottom">
              <div className="foundation-copyright" suppressHydrationWarning>
                © {copyrightYear} Trilemma Foundation. All rights reserved.
              </div>
              <div className="foundation-legal">
                {legal.map((item) => (
                  <FoundationAnchor
                    key={item.href}
                    href={
                      isFoundationSite
                        ? item.href
                        : new URL(item.href, foundationOrigin).href
                    }
                    LinkComponent={LinkComponent}
                    className="foundation-focus foundation-legal-link"
                  >
                    {item.label}
                  </FoundationAnchor>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
