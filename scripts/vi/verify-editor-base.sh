#!/usr/bin/env bash
set -euo pipefail

# Run on GitHub Actions. Revert only the changed provider/editor UI, build the
# same source, and prove the new browser test catches the original missing pen.
source_root="$PWD"
patch="$source_root/scripts/vi/all-provider-model-edit.patch"
includes=(
  'web/src/components/connections/ProviderDetailView.svelte'
  'web/src/components/connections/AddCustomModelModal.svelte'
)
apply_ui() {
  local extra=()
  for f in "${includes[@]}"; do extra+=(--include="$f"); done
  git -C "$source_root/.." apply --unsafe-paths --directory="$source_root" "$@" "${extra[@]}" "$patch"
}
# Ensure git apply uses relative path or patch filtered via python/gitdiff? Wait: --unsafe-paths with --directory resolves relative paths against CWD, whereas patch paths are a/... b/...
# If we filter the patch to a temp file without --directory and run inside $source_root:
filter_patch="$(mktemp)"
python3 - "$patch" "$filter_patch" "${includes[@]}" <<'PY'
import sys
from pathlib import Path
src, dst, *targets = sys.argv[1:]
wanted = set(targets)
chunks = Path(src).read_text().split('diff --git ')
out = []
for c in chunks[1:]:
    header = c.splitlines()[0]
    a_path = header.split()[0].removeprefix('a/')
    if a_path in wanted:
        out.append('diff --git ' + c)
Path(dst).write_text(''.join(out))
PY
apply_ui() {
  git -C "$source_root/.." apply --unsafe-paths --directory="$source_root" "$@" "$filter_patch"
}
before_hash="$(sha256sum "$source_root/web/src/components/connections/ProviderDetailView.svelte" | awk '{print $1}')"
apply_ui -R --check
apply_ui -R
after_hash="$(sha256sum "$source_root/web/src/components/connections/ProviderDetailView.svelte" | awk '{print $1}')"
if [[ "$before_hash" == "$after_hash" ]]; then
  echo 'Expected ProviderDetailView.svelte to change after reverting UI patch.' >&2
  exit 1
fi
restore_ui() {
  apply_ui
  rm -f "$filter_patch"
}
trap restore_ui EXIT
(
  cd web
  VI_LOCALE=en bun run build
)
go build -trimpath -ldflags='-s -w -X 9router/proxy/internal/updater.DefaultUpdateURL= -X 9router/proxy/internal/updater.DefaultGitHubRepo=' -o 9router-go-before ./cmd/9router-go/
restore_ui
trap - EXIT
mkdir -p web/vi-report/before
cd web
set +e
E2E_GATEWAY_BINARY="$PWD/../9router-go-before" E2E_SHOTS="$PWD/vi-report/before" \
  bun test e2e/allProviderModelEdit.test.ts --test-name-pattern 'enabled registry' > vi-report/fail-on-base.txt 2>&1
status=$?
set -e
cat vi-report/fail-on-base.txt
if [[ "$status" -eq 0 ]] || ! grep -q 'registered-model-edit' vi-report/fail-on-base.txt; then
  echo 'Expected the original UI to fail on the missing registered-model-edit pencil.' >&2
  exit 1
fi
echo 'Regression confirmed: unchanged provider UI fails the new browser test.'
