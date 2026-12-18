#!/bin/sh
# Exit zero only for known maintenance changes across the entire deployed range.
set -eu
[ "${VERCEL_ENV-}:${VERCEL_GIT_PROVIDER-}:${VERCEL_GIT_COMMIT_REF-}" = production:github:main ] || exit 1
old=${VERCEL_GIT_PREVIOUS_SHA-}
new=${VERCEL_GIT_COMMIT_SHA-}
[ "${#old}" = 40 ] && [ "${#new}" = 40 ] || exit 1
case "$old$new" in *[!0-9a-f]*) exit 1 ;; esac
[ "$(git rev-parse HEAD)" = "$new" ] || exit 1
git merge-base --is-ancestor "$old" "$new" || exit 1
paths=$(git diff --name-only --no-renames "$old" "$new" --) || exit 1
[ -n "$paths" ] || exit 1
printf '%s\n' "$paths" | while IFS= read -r path; do
  case "$path" in
    .github/ISSUE_TEMPLATE/*|.github/PULL_REQUEST_TEMPLATE.md|.github/workflows/*|CONTRIBUTING.md|CODE_OF_CONDUCT.md|SECURITY.md) ;;
    *) exit 1 ;;
  esac
done
