#!/usr/bin/env python3
"""Build only a published, main-merged upstream release plus the VI overlay."""
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REPO = 'luqman-v1/9router-go'


def api(endpoint):
    return json.loads(subprocess.check_output(['gh', 'api', endpoint]))


def apply_feature_overlay(dest, overlay_sha):
    manifest = json.loads((ROOT / 'scripts/vi/feature-overlay.json').read_text())
    files = manifest['files']
    if not files or any(Path(p).is_absolute() or '..' in Path(p).parts for p in files):
        raise SystemExit('Invalid feature overlay manifest')
    # exp.15 already accepts explicit LLM probes in the chat lane.
    probe = 'internal/handlers/media/model_test_ping.go'
    if 'case "", "llm", "embedding", "image", "tts", "stt", "video", "systemone":' in (dest / probe).read_text():
        files.remove(probe)
    # exp.7 already classifies Codex images. Keep our extra UI controls.
    models = 'web/src/lib/models.ts'
    registry = 'internal/providers/registry_models.go'
    image = (dest / models).read_text()
    if '\n      "name": "GPT Image 2.6 Flare",\n      "kind": "image"' in image:
        files.remove(registry)  # Codex and cx kinds are covered by codex_image_catalog_test.go.
        for variant in ('Flare', 'Sunburst'):
            name = f'      "name": "GPT Image 2.6 {variant}",\n'
            if image.count(name + '      "kind": "image"') != 1:
                raise SystemExit(f'Unexpected Codex image entry: {variant}')
            image = image.replace(name + '      "kind": "image"', name +
                '      "capabilities": ["text2img", "edit", "multiImage"],\n'
                '      "params": ["size", "quality", "background", "image_detail", "output_format"],\n      "kind": "image"')
        (dest / models).write_text(image)
        files.remove(models)
    # The modal gained a multiline backdrop handler; anchor its overlay on the dialog itself.
    dialog = 'web/src/components/CliToolsView.svelte'
    files.remove(dialog)
    patch = subprocess.check_output(['git', 'diff', '--binary', manifest['base_commit'],
                                     overlay_sha, '--', *files], cwd=ROOT)
    dialog_patch = subprocess.check_output(['git', 'diff', '-U1', manifest['base_commit'], overlay_sha, '--', dialog], cwd=ROOT)
    backdrop = b'  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">'
    if backdrop not in (dest / dialog).read_bytes():
        dialog_patch = dialog_patch.replace(b' ' + backdrop + b'\n-', b'   >\n-')
    patch += dialog_patch
    if not patch:
        raise SystemExit('OpenCode feature overlay is empty; refusing an incomplete build')
    for name in manifest.get('patches', []):
        path = Path(name)
        if path.is_absolute() or '..' in path.parts:
            raise SystemExit('Invalid feature overlay patch path')
        feature = subprocess.check_output(['git', 'show', f'{overlay_sha}:{name}'], cwd=ROOT)
        if path.name == 'provider-quota-windows.patch':
            # exp.4 adds OpenCode ACP to the supported providers row, but not the API-key row.
            row = b'"free-pi", "freebuff", "opencode-go", "opencode-zen", "qoder", "qoder-cn", "qoder-team"'
            expanded = row.replace(b'"opencode-go"', b'"opencode-acp", "opencode-go"')
            if expanded + b', "trae",' in (dest / 'internal/handlers/dashboard/connections.go').read_bytes():
                for tail in (b', "trae",', b', "synthetic", "trae",'):
                    feature = feature.replace(row + tail, expanded + tail)
        patch += feature
    # exp.12 ships client.ts with CRLF; match the LF overlay without relaxing context checks.
    client = dest / 'web/src/api/client.ts'
    raw = client.read_bytes()
    if b'\r\n' in raw:
        client.write_bytes(raw.replace(b'\r\n', b'\n'))
    command = ['git', 'apply', '--directory=' + dest.name]
    # Never replace an updated upstream file with our older copy. Context must
    # still match; an incompatible release needs a reviewed overlay update.
    subprocess.run(command + ['--check', '-'], cwd=ROOT, input=patch, check=True)
    subprocess.run(command + ['-'], cwd=ROOT, input=patch, check=True)


def main():
    tag = os.environ.get('SOURCE_TAG', '').strip()
    releases = [r for r in api(f'repos/{REPO}/releases?per_page=100') if not r['draft']]
    if not tag:
        tag = max(releases, key=lambda r: r['published_at'])['tag_name']
    if not re.fullmatch(r'v\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]+)?', tag):
        raise SystemExit('Invalid source tag')
    release = api(f'repos/{REPO}/releases/tags/{tag}')
    if release['draft']:
        raise SystemExit('Draft upstream release is not permitted')
    version = tag[1:]
    # A published release is necessary but not sufficient: enforce the repo's
    # merged-only rule by checking ancestry against upstream main.
    subprocess.run(['git', 'fetch', '--no-tags', 'https://github.com/' + REPO + '.git',
                    f'refs/tags/{tag}:refs/vi-source/{tag}', 'refs/heads/main:refs/vi-source/main'], check=True)
    ref = f'refs/vi-source/{tag}'
    subprocess.run(['git', 'merge-base', '--is-ancestor', ref, 'refs/vi-source/main'], check=True)
    sha = subprocess.check_output(['git', 'rev-parse', ref + '^{commit}'], text=True).strip()
    overlay_sha = os.environ.get('GITHUB_SHA', subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip())
    dest = ROOT / 'vi-source'
    if dest.exists():
        raise SystemExit('vi-source must be a new build directory')
    with tempfile.TemporaryDirectory() as temp:
        archive = Path(temp) / 'source.tar'
        with archive.open('wb') as output:
            subprocess.run(['git', 'archive', '--format=tar', ref], stdout=output, check=True)
        dest.mkdir()
        with tarfile.open(archive) as source:
            source.extractall(dest, filter='data')
    if (dest / 'VERSION').read_text().strip() != version:
        raise SystemExit('Published tag and VERSION disagree')
    apply_feature_overlay(dest, overlay_sha)
    for relative in ['web/scripts/vi', 'scripts/vi']:
        shutil.copytree(ROOT / relative, dest / relative, dirs_exist_ok=True)
    vite = dest / 'web/vite.config.ts'
    value = vite.read_text()
    if "import { defineConfig } from 'vite'" not in value or 'plugins: [svelte(),' not in value:
        raise SystemExit('Upstream Vite configuration changed; review the VI integration')
    value = value.replace("import { defineConfig } from 'vite'", "import { defineConfig } from 'vite'\nimport { vietnamesePlugin } from './scripts/vi/plugin.mjs'")
    value = value.replace('plugins: [svelte(),', 'plugins: [vietnamesePlugin(), svelte(),')
    vite.write_text(value)
    provenance = {'locale': 'vi', 'upstream_repo': REPO, 'upstream_tag': tag,
                  'upstream_sha': sha, 'overlay_sha': overlay_sha,
                  'upstream_prerelease': release['prerelease']}
    (dest / 'vi-provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
        out.write(f'tag={tag}\nversion={version}\nsha={sha}\n')
    print(json.dumps(provenance))


if __name__ == '__main__':
    main()
