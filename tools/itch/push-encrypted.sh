#!/bin/sh
# Build the scrambled itch.io release and commit it to the 'encrypted' branch (game files at the root).
# Usage: sh tools/itch/push-encrypted.sh "message"   (run from the repo root; pushes origin encrypted)
set -e
REPO=$(pwd); WT=${TMPDIR:-/tmp}/cqc-encrypted-wt; SRC=$(git rev-parse --short HEAD)
CQC_COMMIT=$(git rev-parse --short HEAD) node tools/itch/build.mjs
rm -rf "$WT"; git worktree prune
if git ls-remote --exit-code origin refs/heads/encrypted >/dev/null 2>&1; then
  git fetch -q origin encrypted; git worktree add -q "$WT" FETCH_HEAD; (cd "$WT" && git checkout -q -B encrypted)
else
  git worktree add -q --detach "$WT"; (cd "$WT" && git checkout -q --orphan encrypted && git rm -rq --cached .)
fi
cd "$WT"; find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$REPO/dist-itch/release/." .
printf 'CQC Loop, itch.io build (scrambled, locked to itch.io). Readable source: branch main.\nUpload: GitHub Code -> Download ZIP, or zip these files with index.html at the top.\n' > BUILD.txt
git add -A; git commit -qm "itch.io release build from $SRC: ${1:-update}" || echo "nothing new"
git push -q -u origin encrypted
cd "$REPO"; git worktree remove --force "$WT"
