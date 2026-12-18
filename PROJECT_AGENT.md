# Repository agent notes

This file is for people and coding agents working in this repository. The published site agent entrypoint is [`static/AGENTS.md`](static/AGENTS.md) (served at `/AGENTS.md`). Edit that file when changing the public agent contract.

Before finishing work, run `npm run check`. Fix lint, type, and test failures yourself unless a human decision is required.

## Local header

Every route renders the shared Foundation header from the vendored design contract in `src/design/` (`FoundationHeader`, version in `src/design/contract.json`). The swizzled `src/theme/Navbar` passes this site's own items: Humans and Agents on the left, Templates and Showcase on the right, and the "Build Trilemma" site name. The centred symbol links to https://www.trilemma.foundation. Search, and on doc pages below 997px the "Pages" docs sidebar, are `extraActions`, so they sit in the header's desktop group at 1024px and wider and in the mobile menu below that. Docusaurus's own navbar and drawer are not rendered, so only one header and one overlay exist. Do not pass www's link list or add the Foundation global navigation to this subdomain.

Do not edit `src/design/`, `static/foundation/` or `scripts/check-design-contract.mjs`; they are checksummed. Run `npm run check:design` after changing anything that touches them.
