#!/usr/bin/env python3
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description='Nhập bản nháp và ưu tiên các câu đã rà thủ công')
parser.add_argument('draft', nargs='?')
parser.add_argument('--reviewed', type=Path, help='Tệp JSON gồm các câu vừa được rà thủ công')
options = parser.parse_args()
root = Path(__file__).resolve().parents[2]
target = root / 'web/scripts/vi/vi.json'
data = json.loads(target.read_text())
if options.draft:
    data.update(json.loads(Path(options.draft).read_text()))
reviewed = json.loads((target.parent / 'reviewed.json').read_text())
quality_path = target.parent / 'reviewed-quality.json'
quality = json.loads(quality_path.read_text())
if options.reviewed:
    quality.update(json.loads(options.reviewed.read_text()))
    quality_path.write_text(json.dumps(quality, ensure_ascii=False, indent=2) + '\n')
reviewed.update(quality)
data.update(reviewed)
target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
print(f'Catalogue: {len(data)}; reviewed overrides: {len(reviewed)}')
