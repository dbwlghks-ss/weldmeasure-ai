"""OpenCV ROI-based semi-automatic weld candidate extraction (pre-AI stage)."""

from __future__ import annotations

import base64
from typing import Any

import cv2
import numpy as np


class WeldRoiError(Exception):
    """Raised when ROI weld analysis cannot proceed."""

    def __init__(self, message: str) -> None:
        self.message = message
        super().__init__(message)


def detect_welds_stub(metadata: dict[str, Any] | None = None) -> dict[str, Any]:
    """Legacy stub used by /analyze-image until YOLO/SAM lands."""
    _ = metadata
    return {
        "status": "not_implemented",
        "detected_welds": [],
        "count": 0,
        "message": "AI weld detection is not implemented yet",
    }


def analyze_weld_roi(
    bgr: np.ndarray,
    *,
    roi_x: int,
    roi_y: int,
    roi_width: int,
    roi_height: int,
    mm_per_px: float | None = None,
) -> dict[str, Any]:
    """
    Extract a weld-like candidate inside ROI using classical OpenCV heuristics.

    Designed as a replaceable stage before SAM/YOLO segmentation.
    """
    if bgr is None or bgr.size == 0:
        raise WeldRoiError("유효한 이미지가 아닙니다.")

    img_h, img_w = bgr.shape[:2]
    roi = _normalize_roi(roi_x, roi_y, roi_width, roi_height, img_w, img_h)
    x, y, w, h = roi["x"], roi["y"], roi["width"], roi["height"]

    if w < 8 or h < 8:
        raise WeldRoiError("ROI가 너무 작습니다. 용접부 주변을 더 넓게 지정해주세요.")

    crop = bgr[y : y + h, x : x + w]
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    blurred = cv2.GaussianBlur(enhanced, (5, 5), 0)

    # Prefer dark linear seams: invert adaptive threshold + Canny union.
    adaptive = cv2.adaptiveThreshold(
        blurred,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY_INV,
        21,
        5,
    )
    edges = cv2.Canny(blurred, 40, 120)
    candidate = cv2.bitwise_or(adaptive, edges)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    closed = cv2.morphologyEx(candidate, cv2.MORPH_CLOSE, kernel, iterations=2)
    opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, kernel, iterations=1)

    mask, contour, selection_meta = _select_weld_candidate(opened)
    warnings: list[str] = []

    if mask is None or contour is None:
        warnings.append("ROI에서 명확한 용접부 후보를 찾지 못했습니다.")
        empty = _empty_result(roi, mm_per_px, warnings)
        empty["overlay_image_base64"] = _encode_overlay(
            bgr, roi, None, None, crop.copy()
        )
        return empty

    skeleton = _morphological_skeleton(mask)
    pixel_length = _estimate_pixel_length(mask, contour, skeleton)
    if pixel_length <= 0:
        warnings.append("후보 영역은 찾았지만 길이 추정에 실패했습니다.")
        pixel_length = float(cv2.arcLength(contour, True)) / 2.0

    estimated_length_mm: float | None
    if mm_per_px is not None and mm_per_px > 0:
        estimated_length_mm = round(pixel_length * mm_per_px, 4)
    else:
        estimated_length_mm = None
        warnings.append("캘리브레이션이 필요합니다")

    mask_quality_score = _mask_quality_score(mask, contour, selection_meta, w, h)
    confidence_score, confidence_label = _confidence_from_scores(
        mask_quality_score=mask_quality_score,
        pixel_length=pixel_length,
        roi_area=w * h,
        has_calibration=estimated_length_mm is not None,
    )

    if selection_meta.get("elongation", 0) < 1.8:
        warnings.append("선택된 후보가 충분히 길쭉하지 않습니다. ROI를 조정해보세요.")
    if mask_quality_score < 45:
        warnings.append("마스크 품질이 낮아 결과가 불안정할 수 있습니다.")

    overlay_b64 = _encode_overlay(bgr, roi, mask, contour, crop)

    return {
        "status": "ok",
        "engine": "opencv_roi",
        "roi": roi,
        "mask_quality_score": mask_quality_score,
        "estimated_pixel_length": round(float(pixel_length), 2),
        "estimated_length_mm": estimated_length_mm,
        "confidence_score": confidence_score,
        "confidence_label": confidence_label,
        "warnings": warnings,
        "message": (
            "OpenCV ROI 용접부 후보 추출이 완료되었습니다. "
            "딥러닝 세그멘테이션(SAM/YOLO) 전 단계 MVP 결과입니다."
        ),
        "overlay_image_base64": overlay_b64,
        "meta": {
            "contour_area": float(selection_meta.get("area", 0)),
            "elongation": float(selection_meta.get("elongation", 0)),
            "skeleton_pixels": int(np.count_nonzero(skeleton)) if skeleton is not None else 0,
        },
    }


def _normalize_roi(
    x: int,
    y: int,
    width: int,
    height: int,
    image_width: int,
    image_height: int,
) -> dict[str, int]:
    if width <= 0 or height <= 0:
        raise WeldRoiError("잘못된 ROI입니다. width/height는 양수여야 합니다.")

    x2 = x + width
    y2 = y + height
    left = int(max(0, min(x, x2)))
    top = int(max(0, min(y, y2)))
    right = int(min(image_width, max(x, x2)))
    bottom = int(min(image_height, max(y, y2)))
    w = right - left
    h = bottom - top
    if w <= 0 or h <= 0:
        raise WeldRoiError("ROI가 이미지 범위를 벗어나거나 비어 있습니다.")
    return {"x": left, "y": top, "width": w, "height": h}


def _select_weld_candidate(
    binary: np.ndarray,
) -> tuple[np.ndarray | None, np.ndarray | None, dict[str, float]]:
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return None, None, {}

    best = None
    best_score = -1.0
    best_meta: dict[str, float] = {}

    for contour in contours:
        area = float(cv2.contourArea(contour))
        if area < 20:
            continue
        peri = float(cv2.arcLength(contour, True))
        if peri <= 0:
            continue
        rect = cv2.minAreaRect(contour)
        (rw, rh) = rect[1]
        major = max(rw, rh)
        minor = max(1.0, min(rw, rh))
        elongation = major / minor
        # Prefer elongated, reasonably large blobs typical of weld beads.
        score = area * (1.0 + min(elongation, 8.0) * 0.35)
        if score > best_score:
            best_score = score
            best = contour
            best_meta = {
                "area": area,
                "perimeter": peri,
                "elongation": float(elongation),
                "major": float(major),
                "minor": float(minor),
            }

    if best is None:
        return None, None, {}

    mask = np.zeros(binary.shape, dtype=np.uint8)
    cv2.drawContours(mask, [best], -1, 255, thickness=-1)
    return mask, best, best_meta


def _morphological_skeleton(mask: np.ndarray) -> np.ndarray:
    """Zhang-Suen-like morphological skeleton via iterative thinning."""
    img = (mask > 0).astype(np.uint8) * 255
    skeleton = np.zeros_like(img)
    element = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
    temp = img.copy()

    while True:
        eroded = cv2.erode(temp, element)
        opened = cv2.dilate(eroded, element)
        residual = cv2.subtract(temp, opened)
        skeleton = cv2.bitwise_or(skeleton, residual)
        temp = eroded
        if cv2.countNonZero(temp) == 0:
            break

    return skeleton


def _estimate_pixel_length(
    mask: np.ndarray,
    contour: np.ndarray,
    skeleton: np.ndarray,
) -> float:
    skeleton_count = int(np.count_nonzero(skeleton))
    if skeleton_count >= 5:
        # Approximate 8-connected skeleton length.
        return float(skeleton_count)

    # Fallback: half perimeter of exterior contour (centerline-ish for thin blobs)
    peri = float(cv2.arcLength(contour, True))
    if peri > 0:
        return peri / 2.0

    # Last resort: major axis of min-area rect
    rect = cv2.minAreaRect(contour)
    return float(max(rect[1]))


def _mask_quality_score(
    mask: np.ndarray,
    contour: np.ndarray,
    meta: dict[str, float],
    roi_w: int,
    roi_h: int,
) -> int:
    roi_area = max(1, roi_w * roi_h)
    fill = float(np.count_nonzero(mask)) / roi_area
    elongation = float(meta.get("elongation", 1.0))
    area = float(meta.get("area", 0.0))

    score = 55.0
    if 0.01 <= fill <= 0.45:
        score += 18
    elif fill > 0.6:
        score -= 15
    else:
        score -= 5

    if elongation >= 3.0:
        score += 15
    elif elongation >= 2.0:
        score += 8
    elif elongation < 1.4:
        score -= 12

    if area < 40:
        score -= 10
    elif area > 200:
        score += 5

    return int(max(0, min(100, round(score))))


def _confidence_from_scores(
    *,
    mask_quality_score: int,
    pixel_length: float,
    roi_area: int,
    has_calibration: bool,
) -> tuple[int, str]:
    score = mask_quality_score * 0.7
    if pixel_length >= 40:
        score += 12
    elif pixel_length >= 20:
        score += 6
    else:
        score -= 8

    if roi_area < 40 * 40:
        score -= 8

    if has_calibration:
        score += 5
    else:
        score -= 5

    final = int(max(0, min(100, round(score))))
    if final >= 85:
        label = "신뢰 가능"
    elif final >= 70:
        label = "참고 가능"
    else:
        label = "재측정 권장"
    return final, label


def _empty_result(
    roi: dict[str, int],
    mm_per_px: float | None,
    warnings: list[str],
) -> dict[str, Any]:
    if mm_per_px is None or mm_per_px <= 0:
        warnings = [*warnings, "캘리브레이션이 필요합니다"]
    return {
        "status": "ok",
        "engine": "opencv_roi",
        "roi": roi,
        "mask_quality_score": 15,
        "estimated_pixel_length": 0.0,
        "estimated_length_mm": None,
        "confidence_score": 20,
        "confidence_label": "재측정 권장",
        "warnings": warnings,
        "message": "용접부 후보를 찾지 못했습니다. ROI를 다시 지정해보세요.",
        "overlay_image_base64": None,
        "meta": {"contour_area": 0.0, "elongation": 0.0, "skeleton_pixels": 0},
    }


def _encode_overlay(
    full_bgr: np.ndarray,
    roi: dict[str, int],
    mask: np.ndarray | None,
    contour: np.ndarray | None,
    crop_bgr: np.ndarray,
) -> str:
    """Return base64 PNG of ROI crop overlay (mask + contour)."""
    overlay = crop_bgr.copy()
    x, y, w, h = roi["x"], roi["y"], roi["width"], roi["height"]

    if mask is not None:
        tint = overlay.copy()
        tint[mask > 0] = (40, 200, 90)  # green-ish BGR
        overlay = cv2.addWeighted(overlay, 0.55, tint, 0.45, 0)

    if contour is not None:
        cv2.drawContours(overlay, [contour], -1, (255, 80, 255), 2)

    # Also draw ROI frame on a scaled full-image preview strip is optional;
    # returning crop overlay keeps payload smaller and clearer.
    _ = (full_bgr, x, y, w, h)
    cv2.rectangle(overlay, (0, 0), (overlay.shape[1] - 1, overlay.shape[0] - 1), (80, 220, 80), 2)

    ok, buf = cv2.imencode(".png", overlay)
    if not ok:
        return ""
    return base64.b64encode(buf.tobytes()).decode("ascii")
