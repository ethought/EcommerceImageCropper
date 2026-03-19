import tempfile
import unittest
from pathlib import Path

from PIL import Image

from app.cropper import CropRect, batch_crop_images


class CropperTests(unittest.TestCase):
    def test_batch_crop_writes_expected_size(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            source = root / "source.jpg"
            output = root / "out"

            image = Image.new("RGB", (200, 120), color=(255, 0, 0))
            image.save(source, format="JPEG")

            rect = CropRect(left=10, top=10, right=110, bottom=60)
            paths = batch_crop_images([source], output, rect)

            self.assertEqual(len(paths), 1)
            self.assertTrue(paths[0].exists())
            with Image.open(paths[0]) as result:
                self.assertEqual(result.size, (100, 50))


if __name__ == "__main__":
    unittest.main()
