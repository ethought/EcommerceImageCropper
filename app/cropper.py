from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from PIL import Image


@dataclass(frozen=True)
class CropRect:
    left: int
    top: int
    right: int
    bottom: int

    def normalized(self) -> "CropRect":
        left, right = sorted((self.left, self.right))
        top, bottom = sorted((self.top, self.bottom))
        return CropRect(left=left, top=top, right=right, bottom=bottom)

    def clamped(self, width: int, height: int) -> "CropRect":
        normalized = self.normalized()
        return CropRect(
            left=max(0, min(normalized.left, width - 1)),
            top=max(0, min(normalized.top, height - 1)),
            right=max(1, min(normalized.right, width)),
            bottom=max(1, min(normalized.bottom, height)),
        )

    def is_valid(self) -> bool:
        normalized = self.normalized()
        return normalized.right > normalized.left and normalized.bottom > normalized.top


def crop_single_image(source: Path, destination: Path, rect: CropRect, quality: int = 92) -> None:
    with Image.open(source) as image:
        prepared = rect.clamped(image.width, image.height)
        if not prepared.is_valid():
            raise ValueError("Invalid crop rectangle after clamping.")

        cropped = image.crop((prepared.left, prepared.top, prepared.right, prepared.bottom))
        destination.parent.mkdir(parents=True, exist_ok=True)
        cropped.convert("RGB").save(destination, format="JPEG", quality=quality, optimize=True)


def batch_crop_images(
    sources: Iterable[Path],
    output_dir: Path,
    rect: CropRect,
    quality: int = 92,
    prefix: str = "cropped_",
) -> list[Path]:
    output_paths: list[Path] = []
    output_dir.mkdir(parents=True, exist_ok=True)

    for source in sources:
        target_name = f"{prefix}{source.stem}.jpg"
        destination = output_dir / target_name
        crop_single_image(source=source, destination=destination, rect=rect, quality=quality)
        output_paths.append(destination)

    return output_paths
