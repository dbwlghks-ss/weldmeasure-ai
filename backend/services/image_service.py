"""Basic image I/O helpers for WeldMeasure AI backend stubs."""

from __future__ import annotations

from io import BytesIO
from typing import Any

from fastapi import UploadFile
from PIL import Image


async def read_upload_bytes(file: UploadFile) -> bytes:
    """Read an uploaded file into memory."""
    return await file.read()


def inspect_image_bytes(content: bytes, filename: str | None) -> dict[str, Any]:
    """
    Return lightweight metadata for an uploaded image.

    Does not run AI / OpenCV analysis — only file identity and pixel size.
    """
    width: int | None = None
    height: int | None = None
    format_name: str | None = None

    try:
        with Image.open(BytesIO(content)) as image:
            width, height = image.size
            format_name = image.format
    except Exception:
        # Keep stub resilient for non-image uploads while API scaffolding is used.
        width, height, format_name = None, None, None

    return {
        "filename": filename or "unknown",
        "size_bytes": len(content),
        "width": width,
        "height": height,
        "format": format_name,
        "status": "received",
        "message": "Image accepted. AI analysis is not enabled yet.",
    }
