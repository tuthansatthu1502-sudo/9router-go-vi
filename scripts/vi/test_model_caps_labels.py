import re
import unittest
from pathlib import Path


class ModelCapsDisplayTests(unittest.TestCase):
    def test_display_metadata_matches_published_server_fields(self):
        source = Path(__file__).resolve().parents[2] / 'vi-source'
        metadata = source / 'internal/providers/capsoverride.go'
        if not metadata.exists():
            self.skipTest('Requires the prepared published upstream source')
        wire = {
            key: (label, desc)
            for key, label, desc in re.findall(
                r'\{"(\w+)", "([^"]+)", "([^"]+)", "(?:boolean|number)"\}',
                metadata.read_text(),
            )
        }
        component = source / 'web/src/components/connections/ModelCapsEditorModal.svelte'
        display = {
            key: (label, desc)
            for key, label, desc in re.findall(
                r"(\w+): \{ label: '([^']+)', desc: '([^']+)' \}",
                component.read_text(),
            )
        }
        self.assertTrue(wire, 'Published server capability metadata must be found')
        self.assertEqual(display, wire, 'Every server field needs matching display metadata')


if __name__ == '__main__':
    unittest.main()
