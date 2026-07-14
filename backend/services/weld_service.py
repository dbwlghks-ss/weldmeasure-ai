"""Weld detection / measurement service stubs for future YOLO / SAM integration."""

from __future__ import annotations

from typing import Any


def detect_welds_stub(metadata: dict[str, Any]) -> dict[str, Any]:
    """
    Placeholder for automatic weld-path detection.

    YOLO / SAM are intentionally not wired yet.
    """
    _ = metadata
    return {
        "status": "not_implemented",
        "detected_welds": [],
        "message": "Automatic weld detection (YOLO/SAM) is not enabled yet.",
    }
