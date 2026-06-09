from __future__ import annotations

from pathlib import Path

import imagehash
import mss
from PIL import Image


class InvalidRectError(ValueError):
    pass


def grab_rect(rect: tuple[int, int, int, int]) -> Image.Image:
    left, top, right, bottom = rect
    width = right - left
    height = bottom - top
    if width <= 0 or height <= 0:
        raise InvalidRectError(f"invalid rect={rect}")

    with mss.mss() as sct:
        raw = sct.grab(
            {
                "left": left,
                "top": top,
                "width": width,
                "height": height,
            }
        )
        return Image.frombytes("RGB", raw.size, raw.rgb)


def compute_phash(img: Image.Image, thumb_size: tuple[int, int]) -> imagehash.ImageHash:
    thumb = img.copy()
    thumb.thumbnail(thumb_size)
    return imagehash.phash(thumb)


def _scaled_for_storage(img: Image.Image, scale_ratio: float) -> Image.Image:
    if scale_ratio >= 0.999:
        return img

    width = max(1, int(round(img.width * scale_ratio)))
    height = max(1, int(round(img.height * scale_ratio)))
    if (width, height) == img.size:
        return img

    resampling = getattr(Image, "Resampling", Image).LANCZOS
    return img.resize((width, height), resampling)


def save_jpeg(img: Image.Image, out_path: Path, quality: int, scale_ratio: float = 1.0) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    storage_img = _scaled_for_storage(img, scale_ratio)
    storage_img.save(out_path, "JPEG", quality=quality, optimize=True)
