#!/usr/bin/env python3
"""Install only a tested private VI release; keep a binary/SQLite rollback point."""
import argparse
import fcntl
import hashlib
import json
import re
import os
import platform
import shlex
import shutil
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CONFIG = Path('/etc/9router-go-vi.json')
LONGBOX_RUN = Path('/var/run/longbox')
PROC = Path('/proc')
GATEWAY = Path('/usr/local/lib/9router-go-vi/9router-go')
LOCAL_SERVICES = Path('/usr/local/bin/local-services')
LOCAL_RUN = Path('/run/local-services')
REQUIRED_CHECKS = {'catalogue', 'interpolation', 'frontend-tests', 'svelte-ratchet',
                   'english-build', 'vietnamese-build', 'go-tests', 'integration', 'browser-smoke'}


def command(args, **kwargs):
    return subprocess.check_output(args, text=True, **kwargs).strip()


def privileged(args):
    subprocess.run(([] if os.geteuid() == 0 else ['sudo', '-n']) + args, check=True)


def healthy(port):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=3) as response:
            return response.status == 200
    except Exception:
        return False


def wait_healthy(port, seconds=40):
    for _ in range(seconds):
        if healthy(port):
            return True
        time.sleep(1)
    return False


def longbox_pid():
    """Accept only the gateway child owned by its existing longbox supervisor."""
    try:
        pid = int((LONGBOX_RUN / '9router-go.pid').read_text())
        parent = int((LONGBOX_RUN / '9router-go.supervisor.pid').read_text())
        status = (PROC / str(pid) / 'status').read_text()
        executable = os.readlink(PROC / str(pid) / 'exe').removesuffix(' (deleted)')
        args = (PROC / str(parent) / 'cmdline').read_bytes().split(b'\0')
    except (FileNotFoundError, ProcessLookupError):
        return None
    ppid = next(line.split(':', 1)[1].strip() for line in status.splitlines() if line.startswith('PPid:'))
    expected = [b'/usr/local/bin/longbox-supervise', b'9router-go']
    if pid <= 1 or parent <= 1 or ppid != str(parent) or executable != str(GATEWAY) \
            or args[1:3] != expected or str(GATEWAY).encode() not in args[3:]:
        raise RuntimeError('Không xác minh được tiến trình 9Router của longbox-supervise')
    return pid


def local_services_pid():
    try:
        pid = int((LOCAL_RUN / '9router-go.pid').read_text())
        executable = os.readlink(PROC / str(pid) / 'exe').removesuffix(' (deleted)')
        args = (PROC / str(pid) / 'cmdline').read_bytes().split(b'\0')
    except (FileNotFoundError, ProcessLookupError):
        return None
    if pid <= 1 or executable not in {str(GATEWAY), '/usr/local/bin/9router-go'} or args[1:2] != [b'serve']:
        raise RuntimeError('Không xác minh được tiến trình 9Router của local-services')
    return pid


def binary_name():
    arch = {'x86_64': 'amd64', 'aarch64': 'arm64', 'arm64': 'arm64'}.get(platform.machine().lower())
    if arch is None:
        raise RuntimeError('Kiến trúc máy chưa được hỗ trợ')
    return '9router-go-linux-' + arch


def check_restart(service):
    if service == '9router-go.service' and LOCAL_SERVICES.is_file():
        if local_services_pid() is None:
            raise RuntimeError('Không tìm thấy tiến trình 9Router của local-services')
        return
    if shutil.which('systemctl'):
        return
    if service != '9router-go.service' or longbox_pid() is None:
        raise RuntimeError('Không tìm thấy bộ giám sát 9Router đang chạy')


def restart_gateway(service):
    if service == '9router-go.service' and LOCAL_SERVICES.is_file():
        check_restart(service)
        privileged([str(LOCAL_SERVICES), 'restart', '9router-go'])
        return
    if shutil.which('systemctl'):
        privileged(['systemctl', 'restart', service])
        return
    check_restart(service)
    previous = longbox_pid()
    os.kill(previous, signal.SIGTERM)
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        current = longbox_pid()
        if current is not None and current != previous:
            return
        time.sleep(0.2)
    raise RuntimeError('longbox-supervise chưa khởi động lại 9Router')


def valid_release_tag(tag):
    return bool(re.fullmatch(r'(?:[1-9][0-9]*\.(?:0|[1-9][0-9]*)(?:-stable)?|vi-[A-Za-z0-9.+-]+)', tag))


def main():
    parser = argparse.ArgumentParser(description='Cập nhật 9router-go kèm bản Việt hóa đã kiểm thử')
    parser.add_argument('--check', action='store_true', help='Chỉ kiểm tra, không cài đặt')
    parser.add_argument('--request-build', action='store_true', help='Yêu cầu Actions kiểm tra và build bản upstream mới nhất')
    parser.add_argument('--version', action='store_true', help='Hiện phiên bản Việt hóa đang cài')
    parser.add_argument('--release-tag', help='Cài đúng release đã xác minh, kể cả bản nháp riêng tư')
    options = parser.parse_args()
    config = json.loads(CONFIG.read_text())
    repo, service, port = config['repository'], config['service'], config['port']
    manifest_path = Path('/usr/local/share/9router-go-vi/vi-build.json')
    if options.version:
        data = json.loads(manifest_path.read_text())
        print('9router-go version ' + (data['release_tag'] if re.fullmatch(r'[0-9]+\.[0-9]+(?:-stable)?', data['release_tag']) else data['upstream_tag'][1:]) + ' (linux/' + binary_name().rsplit('-', 1)[1] + ') · Tiếng Việt')
        print('Bản build: ' + data['release_tag'] + ' · Upstream: ' + data['upstream_tag'])
        print('Cập nhật kèm Việt hóa: 9router-go update')
        return
    os.environ['GH_CONFIG_DIR'] = config['gh_config_dir']
    state = Path(config['state_dir'])
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    lock = (state / 'update.lock').open('w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('Một lượt cập nhật khác đang chạy; giữ nguyên bản hiện tại.')
        return
    if options.request_build:
        subprocess.run(['gh', 'workflow', 'run', 'vi-build.yml', '--repo', repo, '--ref', 'main'], check=True)
        print('Đã yêu cầu GitHub Actions build bản mới kèm tiếng Việt. Chỉ bản vượt kiểm thử mới được cài.')
    if options.release_tag:
        if not valid_release_tag(options.release_tag):
            raise RuntimeError('Tag phát hành Việt hóa không hợp lệ')
        # Draft releases are visible in the authenticated list, not by-tag.
        releases = json.loads(command(['gh', 'api', f'repos/{repo}/releases?per_page=100']))
        releases = [release for release in releases if release['tag_name'] == options.release_tag]
        if not releases:
            raise RuntimeError('Không tìm thấy release đã xác minh trong tài khoản hiện tại')
    else:
        releases = json.loads(command(['gh', 'api', f'repos/{repo}/releases?per_page=30']))
        releases = [r for r in releases if not r['draft'] and valid_release_tag(r['tag_name'])]
    if not releases:
        print('Chưa có bản Việt hóa đã kiểm thử để cài; giữ nguyên bản hiện tại.')
        return
    latest = max(releases, key=lambda r: r.get('published_at') or r.get('created_at', ''))
    if options.release_tag and latest['tag_name'] != options.release_tag:
        raise RuntimeError('Release không khớp tag được yêu cầu')
    installed = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    if installed.get('release_tag') == latest['tag_name']:
        print('Đang dùng bản Việt hóa đã kiểm thử mới nhất: ' + latest['tag_name'])
        return
    with tempfile.TemporaryDirectory(prefix='download-', dir=state) as temp:
        download = Path(temp)
        asset = binary_name()
        subprocess.run(['gh', 'release', 'download', latest['tag_name'], '--repo', repo,
                         '--dir', str(download), '--pattern', 'vi-build.json', '--pattern',
                         asset, '--pattern', 'SHA256SUMS.txt'], check=True)
        manifest = json.loads((download / 'vi-build.json').read_text())
        if manifest.get('locale') != 'vi' or manifest.get('release_tag') != latest['tag_name']:
            raise RuntimeError('Thông tin bản Việt hóa không hợp lệ')
        if not REQUIRED_CHECKS.issubset(manifest.get('checks', [])):
            raise RuntimeError('Bản build chưa có đủ kết quả kiểm thử bắt buộc')
        candidate = download / asset
        with candidate.open('rb') as binary_file:
            digest = hashlib.file_digest(binary_file, 'sha256').hexdigest()
        expected = manifest.get('binaries', {}).get(asset)
        if expected is None and asset == manifest.get('binary', '9router-go-linux-amd64'):
            expected = manifest['sha256']
        checksums = (download / 'SHA256SUMS.txt').read_text().splitlines()
        if digest != expected or f'{digest}  {asset}' not in checksums:
            raise RuntimeError('SHA-256 không khớp; không cài đặt')
        print('Bản sẵn sàng: ' + latest['tag_name'] + '; SHA-256 đã khớp.')
        if options.check:
            return
        if not healthy(port):
            raise RuntimeError('Dịch vụ hiện tại chưa khỏe; dừng cập nhật để kiểm tra trước')
        check_restart(service)
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        backup = state / 'backups' / stamp
        backup.mkdir(parents=True, mode=0o700)
        (backup / 'vi-backup.json').write_text(json.dumps({'release_tag': latest['tag_name'], 'created_at': stamp}) + '\n')
        real_binary = Path('/usr/local/lib/9router-go-vi/9router-go')
        current = real_binary if real_binary.exists() else Path('/usr/local/bin/9router-go')
        shutil.copy2(current, backup / '9router-go')
        (backup / '9router-go').chmod(0o700)
        if manifest_path.exists():
            shutil.copy2(manifest_path, backup / 'vi-build.json')
        database = Path(config['data_dir']) / 'db/data.sqlite'
        if database.exists():
            with sqlite3.connect('file:' + str(database) + '?mode=ro', uri=True) as source:
                with sqlite3.connect(backup / 'data.sqlite') as target:
                    source.backup(target)
            (backup / 'data.sqlite').chmod(0o600)
        wrapper = download / '9router-go-wrapper'
        wrapper.write_text(('#!/bin/sh\ncase "${1:-}" in\n  update) shift; exec /usr/bin/python3 /usr/local/lib/9router-go-vi/update-install.py --request-build "$@" ;;\n  version) exec /usr/bin/python3 /usr/local/lib/9router-go-vi/update-install.py --version ;;\nesac\nexec /usr/local/lib/9router-go-vi/9router-go "$@"\n').replace('/usr/bin/python3', shlex.quote(sys.executable)))
        old_wrapper = Path('/usr/local/bin/9router-go')
        shutil.copy2(old_wrapper, backup / 'launcher')
        print('Đang áp dụng bản Việt hóa; dịch vụ sẽ khởi động lại trong ít giây.')
        privileged(['install', '-d', '/usr/local/lib/9router-go-vi', '/usr/local/share/9router-go-vi'])
        privileged(['install', '-m', '0755', str(candidate), str(real_binary) + '.new'])
        privileged(['mv', str(real_binary) + '.new', str(real_binary)])
        privileged(['install', '-m', '0755', str(wrapper), '/usr/local/bin/9router-go.new'])
        privileged(['mv', '/usr/local/bin/9router-go.new', '/usr/local/bin/9router-go'])
        try:
            restart_gateway(service)
            if not wait_healthy(port):
                raise RuntimeError('Bản mới không vượt qua kiểm tra sức khỏe')
            version = command([str(real_binary), 'version'])
            if manifest['upstream_tag'][1:] not in version:
                raise RuntimeError('Phiên bản đang chạy không khớp bản build')
        except Exception:
            privileged(['install', '-m', '0755', str(backup / '9router-go'), str(real_binary) + '.rollback'])
            privileged(['mv', str(real_binary) + '.rollback', str(real_binary)])
            privileged(['install', '-m', '0755', str(backup / 'launcher'), '/usr/local/bin/9router-go'])
            restart_gateway(service)
            if not wait_healthy(port):
                raise RuntimeError('Đã khôi phục binary nhưng dịch vụ chưa khỏe')
            print('Bản mới có lỗi; đã khôi phục binary và lệnh khởi chạy trước đó. Bản sao SQLite được giữ riêng, chưa ghi đè dữ liệu đang dùng.')
            raise
        privileged(['install', '-m', '0644', str(download / 'vi-build.json'), str(manifest_path)])
        print('Đã cài: ' + latest['tag_name'])
        print('Bản sao lưu: ' + str(backup))
        owned = sorted(p for p in (state / 'backups').iterdir()
                       if p.is_dir() and (p / 'vi-backup.json').is_file())
        for old in owned[:-3]:
            shutil.rmtree(old)


if __name__ == '__main__':
    main()
