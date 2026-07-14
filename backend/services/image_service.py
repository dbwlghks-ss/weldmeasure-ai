"""Safe image upload loading and OpenCV decoding for WeldMeasure AI."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np
from fastapi import UploadFile


class ImageDecodeError(Exception):
    """Raised when an uploaded file cannot be decoded as an image."""

    def __init__(self, message: str) -> None:
        self.message = message
        super().__init__(message)


@dataclass
class LoadedImage:
    """Decoded OpenCV BGR image plus file metadata."""

    content: bytes
    bgr: np.ndarray
    filename: str
    content_type: str | None
    size_bytes: int
    width: int
    height: int
    channels: int

    def to_file_info(self) -> dict[str, Any]:
        return {
            "filename": self.filename,
            "content_type": self.content_type,
            "size_bytes": self.size_bytes,
            "width": self.width,
            "height": self.height,
            "channels": self.channels,
            "format": _guess_format(self.filename, self.content_type),
        }


async def read_upload_bytes(file: UploadFile, *, max_bytes: int = 25 * 1024 * 1024) -> bytes:
    """Read an uploaded file into memory with a size safeguard."""
    content = await file.read()
    if not content:
        raise ImageDecodeError("업로드된 파일이 비어 있습니다.")
    if len(content) > max_bytes:
        raise ImageDecodeError(
            f"파일이 너무 큽니다. 최대 {max_bytes // (1024 * 1024)}MB까지 지원합니다."
        )
    return content


def decode_opencv_image(
    content: bytes,
    *,
    filename: str | None,
    content_type: str | None,
) -> LoadedImage:
    """
    Decode raw bytes into an OpenCV BGR image.

    Raises ImageDecodeError for invalid / unsupported payloads.
    """
    array = np.frombuffer(content, dtype=np.uint8)
    bgr = cv2.imdecode(array, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ImageDecodeError(
            "이미지를 디코딩할 수 없습니다. JPG/PNG 등 지원 형식을 확인해주세요."
        )

    if bgr.ndim == 2:
        height, width = bgr.shape
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
        channels = 3
    elif bgr.ndim == 3:
        height, width, channels = bgr.shape
    else:
        raise ImageDecodeError("지원하지 않는 이미지 배열 형식입니다.")

    if width <= 0 or height <= 0:
        raise ImageDecodeError("이미지 해상도가 유효하지 않습니다.")

    return LoadedImage(
        content=content,
        bgr=bgr,
        filename=filename or "unknown",
        content_type=content_type,
        size_bytes=len(content),
        width=int(width),
        height=int(height),
        channels=int(channels),
    )


async def load_upload_as_opencv(file: UploadFile) -> LoadedImage:
    """Read + decode an UploadFile into OpenCV format."""
    content = await read_upload_bytes(file)
    return decode_opencv_image(
        content,
        filename=file.filename,
        content_type=file.content_type,
    )


def _guess_format(filename: str | None, content_type: str | None) -> str | None:
    if content_type and "/" in content_type:
        subtype = content_type.split("/", 1)[1].upper()
        if subtype == "JPEG":
            return "JPEG"
        if subtype:
            return subtype

    if filename and "." in filename:
        ext = filename.rsplit(".", 1)[-1].lower()
        mapping = {
            "jpg": "JPEG",
            "jpeg": "JPEG",
            "png": "PNG",
            "bmp": "BMP",
            "webp": "WEBP",
            "tif": "TIFF",
            "tiff": "TIFF",
        }
        return mapping.get(ext)

    return None
