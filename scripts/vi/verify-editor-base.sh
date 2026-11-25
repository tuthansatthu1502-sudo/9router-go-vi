#!/usr/bin/env bash
set -euo pipefail

# Run on GitHub Actions. Revert only the changed provider/editor UI, build the
# same source, and prove the new browser test catches the original missing pen.
source_root="$PWD"
patch="$source_root/scripts/vi/all-provider-model-edit.patch"
includes=(
  --include=web/src/components/connections/ProviderDetailView.svelte
  --include=web/src/components/connections/AddCustomModelModal.svelte
)
apply_ui() {
  git -C "${RUNNER_TEMP:?}" apply --unsafe-paths --directory="$source_root" "$@" "${includes[@]}" "$patch"
}
apply_ui -R --check
apply_ui -R
restore_ui() { apply_ui; }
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
