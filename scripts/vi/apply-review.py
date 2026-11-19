#!/usr/bin/env python3
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
target = root / 'web/scripts/vi/vi.json'
data = json.loads(target.read_text())
if len(sys.argv) > 1:
    data.update(json.loads(Path(sys.argv[1]).read_text()))
reviewed = json.loads((target.parent / 'reviewed.json').read_text())
reviewed.update(json.loads((target.parent / 'reviewed-quality.json').read_text()))
data.update(reviewed)
target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
print(f'Catalogue: {len(data)}; reviewed overrides: {len(reviewed)}')
