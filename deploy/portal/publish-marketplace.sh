#!/usr/bin/env bash
# Build the public Git history exclusively from a generated marketplace snapshot.
set -euo pipefail
umask 022
snapshot=$(cd "${1:?Expected snapshot path}" && pwd)
repository=${2:?Expected absolute bare repository path}
manifest=plugins/design-canvas/.codex-plugin/plugin.json
[[ $repository = /* && -f "$snapshot/$manifest" ]]
version=$(node -p "require(process.argv[1]).version" "$snapshot/$manifest")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# The wrapper uploads only these public files, and only these files enter the Git object store.
files=(.agents/plugins/marketplace.json)
for name in .codex-plugin/plugin.json .mcp.json skills/design-canvas/SKILL.md bin/design-canvas-server bin/design-canvas-server.cmd bin/design-canvas-mcp.mjs assets/mcp-app.html assets/logo.svg LICENSE THIRD-PARTY-NOTICES.txt; do
    files+=("plugins/design-canvas/$name")
done
for file in "${files[@]}"; do
    test -s "$snapshot/$file"
    mkdir -p "$work/$(dirname "$file")"
    install -m 644 "$snapshot/$file" "$work/$file"
done
chmod 755 "$work/plugins/design-canvas/bin/design-canvas-server"
git init --bare --quiet "$repository"
git --git-dir="$repository" symbolic-ref HEAD refs/heads/main
cd "$work"
git init --quiet
git symbolic-ref HEAD refs/heads/main
if git --git-dir="$repository" show-ref --verify --quiet refs/heads/main; then
    git fetch --quiet "$repository" refs/heads/main
    git reset --quiet --soft FETCH_HEAD
    previous=$(git show "HEAD:$manifest" | node -p "JSON.parse(require('fs').readFileSync(0)).version")
    node -e 'const [a,b]=process.argv.slice(1); if(a.localeCompare(b,"en",{numeric:true})>0) process.exit(1)' "$previous" "$version" || { echo 'Refusing marketplace downgrade' >&2; exit 1; }
fi
git add -- "${files[@]}"
if git rev-parse --verify HEAD >/dev/null 2>&1 && git diff --cached --quiet; then
    exit 0
fi
if [[ ${previous:-} == "$version" ]]; then
    echo 'Marketplace version already published with different files' >&2
    exit 1
fi
git -c user.name='Open Design' -c user.email='release@design-canvas.local' commit -qm "Open Design $version"
git push --quiet "$repository" HEAD:refs/heads/main
