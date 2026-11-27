import unittest

from release_notes import ordered_fragment_paths, render_release_notes


class ReleaseNotesTest(unittest.TestCase):
    def test_orders_only_numbered_fragments_newest_first(self):
        paths = [
            ".changes/12-release.md",
            ".changes/README.md",
            ".changes/3-localization.md",
            ".changes/vi-localization.md",
            "elsewhere/14-notes.md",
        ]
        self.assertEqual(
            ordered_fragment_paths(paths),
            [".changes/12-release.md", ".changes/3-localization.md"],
        )

    def test_appends_localized_fragments_to_existing_notes(self):
        notes = render_release_notes("Bản phát hành tiếng Việt.", [
            "### Cấu hình mới\n\n- Đã thêm giới hạn lượt thử.",
            "### Sửa lỗi\n\n- Đã sửa thời gian chờ.",
        ])
        self.assertIn("## Nhật ký thay đổi", notes)
        self.assertIn("### Cấu hình mới", notes)
        self.assertIn("### Sửa lỗi", notes)
        self.assertTrue(notes.endswith("\n"))

    def test_states_when_no_new_fragment_exists(self):
        notes = render_release_notes("Bản phát hành tiếng Việt.", [])
        self.assertIn("Không có mục changelog riêng mới", notes)


if __name__ == "__main__":
    unittest.main()
