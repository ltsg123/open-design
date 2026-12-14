#!/usr/bin/env bash
# Called by the tag workflow after Linux, macOS and Windows checks.
set -euo pipefail
tag=${GITHUB_REF_NAME:?Expected a version tag}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$tag" = "v$(node -p "require('./package.json').version")"
assets="$PWD/dist-release/github"
(cd "$assets" && sha256sum -c SHA256SUMS)
if draft=$(gh release view "$tag" --json isDraft --jq .isDraft); then
  if [[ "$draft" == false ]]; then
    gh release download "$tag" --pattern SHA256SUMS --dir "$RUNNER_TEMP/previous"
    cmp "$RUNNER_TEMP/previous/SHA256SUMS" "$assets/SHA256SUMS"
    exit 0
  fi
else
  notes="docs/releases/$tag.md"
  if [[ -f "$notes" ]]; then
    gh release create "$tag" --verify-tag --draft --title "Open Design $tag" --notes-file "$notes"
  else
    gh release create "$tag" --verify-tag --draft --title "Open Design $tag" --generate-notes
  fi
fi
gh release upload "$tag" "$assets"/* --clobber

# Keep the catalog on a standalone branch, with no development files in its history.
repo="$RUNNER_TEMP/catalog.git"
git init --quiet --bare "$repo"
if [[ -n "$(git ls-remote origin refs/heads/marketplace)" ]]; then
  git fetch --no-tags origin refs/heads/marketplace
  git push "$repo" FETCH_HEAD:refs/heads/main
fi
mkdir -p dist-release/marketplace
tar -xzf "$assets/marketplace.tar.gz" -C dist-release/marketplace
bash deploy/portal/publish-marketplace.sh dist-release/marketplace "$repo"
git fetch --no-tags "$repo" refs/heads/main
git push origin FETCH_HEAD:refs/heads/marketplace
gh release edit "$tag" --draft=false --latest
