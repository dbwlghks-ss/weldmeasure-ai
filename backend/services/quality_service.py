"""Image quality service stubs (frontend already computes MVP heuristics)."""

from __future__ import annotations

from typing import Any


def analyze_quality_stub(metadata: dict[str, Any]) -> dict[str, Any]:
    """
    Placeholder for future OpenCV-based quality scoring.

    Currently echoes dimensions only so the API contract stays stable.
    """
    width = metadata.get("width")
    height = metadata.get("height")

    return {
        "status": "not_implemented",
        "image_width": width,
        "image_height": height,
        "brightness_score": None,
        "contrast_score": None,
        "sharpness_score": None,
        "overall_image_quality_score": None,
        "warnings": [
            "Server-side image quality analysis is reserved for a future release."
        ],
    }
