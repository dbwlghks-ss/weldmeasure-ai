"""OpenCV-based MVP image quality analysis for WeldMeasure AI."""

from __future__ import annotations

from typing import Any, Literal

import cv2
import numpy as np

QualityLabel = Literal["양호", "참고 가능", "재촬영 권장"]

# Analyze on a downscaled copy for stable, fast heuristics on large photos.
_ANALYSIS_MAX_SIDE = 1024


def analyze_image_quality(bgr: np.ndarray) -> dict[str, Any]:
    """
    Compute MVP quality metrics from an OpenCV BGR image.

    Returns width/height, brightness/contrast/sharpness, quality_score/label,
    and warning messages suitable for API responses.
    """
    if bgr is None or not isinstance(bgr, np.ndarray) or bgr.size == 0:
        raise ValueError("유효한 이미지가 아닙니다.")

    height, width = int(bgr.shape[0]), int(bgr.shape[1])
    gray_full = (
        bgr
        if bgr.ndim == 2
        else cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    )

    sample = _downscale_for_analysis(gray_full)
    brightness = float(np.mean(sample))
    contrast = float(np.std(sample))
    sharpness = float(cv2.Laplacian(sample, cv2.CV_64F).var())

    brightness_score = _score_from_ideal_range(
        brightness, ideal_min=70, ideal_max=190, hard_min=15, hard_max=245
    )
    contrast_score = _score_from_ideal_range(
        contrast, ideal_min=28, ideal_max=90, hard_min=5, hard_max=130
    )
    # Typical Laplacian variance spans roughly tens to thousands on photos.
    sharpness_score = float(min(100.0, (sharpness / 18.0) * 100.0))
    resolution_score = _resolution_score(width, height)

    quality_score = int(
        round(
            resolution_score * 0.28
            + brightness_score * 0.24
            + contrast_score * 0.24
            + sharpness_score * 0.24
        )
    )
    quality_score = int(max(0, min(100, quality_score)))
    quality_label = _label_from_score(quality_score)
    warnings = _build_warnings(
        width=width,
        height=height,
        brightness=brightness,
        contrast=contrast,
        sharpness=sharpness,
    )

    return {
        "status": "ok",
        "engine": "opencv",
        "width": width,
        "height": height,
        "brightness": round(brightness, 2),
        "contrast": round(contrast, 2),
        "sharpness": round(sharpness, 2),
        "brightness_score": int(round(brightness_score)),
        "contrast_score": int(round(contrast_score)),
        "sharpness_score": int(round(sharpness_score)),
        "resolution_score": int(round(resolution_score)),
        "quality_score": quality_score,
        "quality_label": quality_label,
        "warnings": warnings,
    }


def _downscale_for_analysis(gray: np.ndarray) -> np.ndarray:
    h, w = gray.shape[:2]
    longest = max(h, w)
    if longest <= _ANALYSIS_MAX_SIDE:
        return gray
    scale = _ANALYSIS_MAX_SIDE / float(longest)
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    return cv2.resize(gray, (new_w, new_h), interpolation=cv2.INTER_AREA)


def _score_from_ideal_range(
    value: float,
    *,
    ideal_min: float,
    ideal_max: float,
    hard_min: float,
    hard_max: float,
) -> float:
    if ideal_min <= value <= ideal_max:
        return 100.0
    if value < ideal_min:
        if value <= hard_min:
            return 0.0
        return ((value - hard_min) / (ideal_min - hard_min)) * 100.0
    if value >= hard_max:
        return 0.0
    return ((hard_max - value) / (hard_max - ideal_max)) * 100.0


def _resolution_score(width: int, height: int) -> float:
    min_side = min(width, height)
    max_side = max(width, height)
    if min_side < 480 or max_side < 640:
        return 35.0
    if min_side < 720:
        return 60.0
    if min_side < 1080:
        return 78.0
    return 95.0


def _label_from_score(score: int) -> QualityLabel:
    if score >= 85:
        return "양호"
    if score >= 70:
        return "참고 가능"
    return "재촬영 권장"


def _build_warnings(
    *,
    width: int,
    height: int,
    brightness: float,
    contrast: float,
    sharpness: float,
) -> list[str]:
    warnings: list[str] = []
    min_side = min(width, height)
    max_side = max(width, height)

    if min_side < 480 or max_side < 640:
        warnings.append("해상도가 낮아 측정 오차가 커질 수 있습니다.")

    if brightness < 45:
        warnings.append("이미지가 너무 어두워 용접부 식별이 어려울 수 있습니다.")
    elif brightness > 210:
        warnings.append("이미지가 너무 밝아 대비가 줄어들 수 있습니다.")

    if contrast < 20:
        warnings.append("대비가 낮아 용접부 경계 식별이 어려울 수 있습니다.")

    if sharpness < 40:
        warnings.append("초점이 흐릴 가능성이 있습니다. 선명한 사진으로 재촬영을 권장합니다.")

    return warnings
