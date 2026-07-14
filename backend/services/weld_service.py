"""Weld detection service stubs for future YOLO / SAM integration."""

from __future__ import annotations

from typing import Any


def detect_welds_stub(metadata: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    Placeholder for automatic weld-path detection.

    YOLO / SAM are intentionally not wired yet.
    """
    _ = metadata
    return {
        "status": "not_implemented",
        "detected_welds": [],
        "count": 0,
        "message": "AI weld detection is not implemented yet",
    }
