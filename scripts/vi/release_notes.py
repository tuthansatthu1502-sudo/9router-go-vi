#!/usr/bin/env python3
"""Append newly added Vietnamese changelog fragments to release notes."""
import argparse
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
FRAGMENT_NAME = re.compile(r"(\d+)-[A-Za-z0-9][A-Za-z0-9._-]*\.md\Z")


def command(args, *, cwd=ROOT):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


def ordered_fragment_paths(paths):
    fragments = []
    for value in paths:
        path = PurePosixPath(value)
        if path.parent != PurePosixPath(".changes"):
            continue
        match = FRAGMENT_NAME.fullmatch(path.name)
        if match:
            fragments.append((int(match.group(1)), value))
    return [path for _, path in sorted(fragments, key=lambda item: (-item[0], item[1]))]


def render_release_notes(base, fragments):
    body = "\n\n".join(text.strip() for text in fragments if text.strip())
    if not body:
        body = "Không có mục changelog riêng mới kể từ bản phát hành Việt hóa trước."
    return base.rstrip() + "\n\n## Nhật ký thay đổi\n\n" + body + "\n"


def previous_overlay(repository):
    releases = json.loads(command(["gh", "api", f"repos/{repository}/releases?per_page=100"]))
    candidates = [
        release for release in releases
        if not release["draft"]
        and (release["tag_name"].startswith("vi-") or re.fullmatch(r"[1-9][0-9]*\.(?:0|[1-9][0-9]*)(?:-stable)?", release["tag_name"]))
        and release.get("published_at")
        and any(asset["name"] == "vi-build.json" for asset in release.get("assets", []))
    ]
    if not candidates:
        raise RuntimeError("Không tìm thấy bản Việt hóa trước đó để xác định changelog mới.")
    latest = max(candidates, key=lambda release: release["published_at"])
    with tempfile.TemporaryDirectory(prefix="vi-release-notes-") as directory:
        subprocess.run(
            ["gh", "release", "download", latest["tag_name"], "--repo", repository,
             "--pattern", "vi-build.json", "--dir", directory],
            cwd=ROOT, check=True,
        )
        manifest = json.loads((Path(directory) / "vi-build.json").read_text())
    overlay = manifest.get("overlay_sha", "")
    if not re.fullmatch(r"[0-9a-f]{40}", overlay):
        raise RuntimeError("Manifest của bản Việt hóa trước không có overlay SHA hợp lệ.")
    return overlay


def new_fragments(previous, current):
    subprocess.run(["git", "cat-file", "-e", f"{previous}^{{commit}}"], cwd=ROOT, check=True)
    subprocess.run(["git", "cat-file", "-e", f"{current}^{{commit}}"], cwd=ROOT, check=True)
    subprocess.run(
        ["git", "merge-base", "--is-ancestor", previous, current], cwd=ROOT, check=True
    )
    changed = command([
        "git", "diff", "--name-only", "--diff-filter=AM", previous, current, "--", ".changes"
    ])
    names = ordered_fragment_paths(changed.splitlines())
    fragments = []
    for name in names:
        text = command(["git", "show", f"{current}:{name}"])
        if not text.startswith("### "):
            raise RuntimeError(f"Changelog fragment phải bắt đầu bằng tiêu đề ###: {name}")
        fragments.append(text)
    return fragments


def main():
    parser = argparse.ArgumentParser(description="Thêm changelog tiếng Việt vào ghi chú release")
    parser.add_argument("--notes", type=Path, required=True)
    parser.add_argument("--provenance", type=Path, required=True)
    parser.add_argument("--repository", default=os.environ.get("GITHUB_REPOSITORY", ""))
    options = parser.parse_args()
    if not options.repository:
        parser.error("thiếu --repository hoặc GITHUB_REPOSITORY")
    provenance = json.loads(options.provenance.read_text())
    current = provenance.get("overlay_sha", "")
    if not re.fullmatch(r"[0-9a-f]{40}", current):
        raise RuntimeError("Provenance không có overlay SHA hợp lệ.")
    previous = previous_overlay(options.repository)
    fragments = new_fragments(previous, current)
    options.notes.write_text(render_release_notes(options.notes.read_text(), fragments))
    print(f"Đã thêm {len(fragments)} mục changelog tiếng Việt vào ghi chú release.")


if __name__ == "__main__":
    main()
