"""OpenCV ROI-based semi-automatic weld *candidate* extraction (pre-AI).

This is NOT automatic ground-truth measurement. Length and centerline are
heuristic suggestions for the user to review and correct in manual path mode.

Priority for length: connected skeleton → PCA projection → minAreaRect →
bbox long side → (last resort) half contour perimeter.
"""

from __future__ import annotations

import base64
import math
from collections import deque
from typing import Any, Literal

import cv2
import numpy as np

try:
    from skimage.morphology import skeletonize as _sk_skeletonize

    _HAS_SKIMAGE = True
except ImportError:  # pragma: no cover
    _HAS_SKIMAGE = False

AnalysisMethod = Literal["skeleton", "pca_projection", "min_area_rect", "fallback"]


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
    """Extract a weld-like candidate inside ROI and propose a centerline."""
    if bgr is None or bgr.size == 0:
        raise WeldRoiError("유효한 이미지가 아닙니다.")

    img_h, img_w = bgr.shape[:2]
    roi = _normalize_roi(roi_x, roi_y, roi_width, roi_height, img_w, img_h)
    x, y, w, h = roi["x"], roi["y"], roi["width"], roi["height"]

    if w < 8 or h < 8:
        raise WeldRoiError("ROI가 너무 작습니다. 용접부 주변을 다시 지정해주세요.")

    crop = bgr[y : y + h, x : x + w].copy()
    mask_bin = _build_candidate_mask(crop)

    warnings: list[str] = [
        "OpenCV 후보 추정값 - 수동 확인 권장",
    ]

    mask, contour, selection_meta = _select_weld_candidate(mask_bin, w, h)
    component_count = int(selection_meta.get("component_count", 0))

    if mask is None or contour is None:
        warnings.append("ROI에서 명확한 용접부 후보를 찾지 못했습니다.")
        empty = _empty_result(roi, mm_per_px, warnings)
        empty["overlay_image_base64"] = _encode_overlay(
            crop,
            mask=None,
            skeleton=None,
            centerline_local=None,
            length_px=None,
            analysis_method=None,
        )
        return empty

    if component_count >= 2:
        warnings.append("ROI 안에 여러 후보가 감지되었습니다.")
        warnings.append("ROI를 더 좁게 선택하면 정확도가 향상될 수 있습니다.")

    fill_ratio = float(selection_meta.get("fill_ratio", 0.0))
    if fill_ratio > 0.32:
        warnings.append(
            "반사광 또는 금속 모서리가 후보에 포함되었을 수 있습니다."
        )

    if float(selection_meta.get("elongation", 0.0)) < 2.0:
        warnings.append(
            "선택된 후보가 충분히 길쭉하지 않습니다. ROI를 조정해보세요."
        )

    skeleton, sk_ok = _extract_skeleton(mask)
    skel_len, skel_endpoints = (
        _skeleton_polyline_length(skeleton) if sk_ok else (0.0, [])
    )
    pca_info = _pca_projection_length(mask)
    rect_info = _min_area_rect_length(contour)
    bbox_info = _bbox_long_side_length(contour)

    length_choice = _choose_length_estimate(
        skeleton_ok=sk_ok,
        skeleton_length=skel_len,
        skeleton_endpoints=skel_endpoints,
        pca=pca_info,
        rect=rect_info,
        bbox=bbox_info,
        contour=contour,
        mask=mask,
    )

    pixel_length = float(length_choice["length_px"])
    analysis_method: AnalysisMethod = length_choice["method"]  # type: ignore[assignment]
    used_pca_fallback = bool(length_choice.get("used_pca_for_broken_skeleton"))

    if used_pca_fallback:
        warnings.append(
            "skeleton이 끊겨 PCA 길이 추정을 사용했습니다."
        )
    elif analysis_method == "pca_projection":
        warnings.append(
            "중심선(skeleton)보다 PCA 투영 길이 추정이 더 안정적입니다."
        )
    elif analysis_method == "fallback":
        warnings.append(
            "대체 길이 계산(fallback)을 사용했습니다. 수동 보정을 권장합니다."
        )

    centerline_local = _build_centerline_points_local(
        mask=mask,
        skeleton=skeleton if sk_ok else None,
        skeleton_ok=sk_ok,
        skeleton_endpoints=skel_endpoints,
        pca=pca_info,
    )
    centerline_points = [
        {"x": float(px + x), "y": float(py + y)} for px, py in centerline_local
    ]

    if pixel_length < 8:
        warnings.append("추정 길이가 매우 짧습니다. ROI/후보를 다시 확인하세요.")
    diag = math.hypot(w, h)
    if pixel_length > diag * 1.25:
        warnings.append(
            "추정 길이가 ROI 대비 비정상적으로 깁니다. 노이즈가 포함되었을 수 있습니다."
        )

    estimated_length_mm: float | None
    if mm_per_px is not None and mm_per_px > 0:
        estimated_length_mm = round(pixel_length * mm_per_px, 4)
    else:
        estimated_length_mm = None
        warnings.append("캘리브레이션이 필요합니다")

    mask_quality_score = _mask_quality_score(
        mask=mask,
        meta=selection_meta,
        roi_w=w,
        roi_h=h,
        skeleton_ok=sk_ok,
        analysis_method=analysis_method,
    )
    confidence_score, confidence_label = _confidence_from_scores(
        mask_quality_score=mask_quality_score,
        pixel_length=pixel_length,
        roi_w=w,
        roi_h=h,
        component_count=component_count,
        elongation=float(selection_meta.get("elongation", 1.0)),
        fill_ratio=fill_ratio,
        skeleton_ok=sk_ok,
        analysis_method=analysis_method,
        has_calibration=estimated_length_mm is not None,
        centerline_count=len(centerline_points),
    )

    if confidence_score < 70:
        warnings.append("재측정/수동 측정 권장")
    elif confidence_score < 85:
        warnings.append("수동 확인 권장")

    seen: set[str] = set()
    unique_warnings: list[str] = []
    for item in warnings:
        if item not in seen:
            seen.add(item)
            unique_warnings.append(item)

    overlay_b64 = _encode_overlay(
        crop,
        mask=mask,
        skeleton=skeleton if sk_ok else None,
        centerline_local=centerline_local,
        length_px=pixel_length,
        analysis_method=analysis_method,
        endpoints=length_choice.get("endpoints") or (
            [(int(p[0]), int(p[1])) for p in centerline_local[:1] + centerline_local[-1:]]
            if len(centerline_local) >= 2
            else []
        ),
    )

    return {
        "status": "ok",
        "engine": "opencv_roi_centerline",
        "roi": roi,
        "mask_quality_score": mask_quality_score,
        "estimated_pixel_length": round(pixel_length, 2),
        "estimated_length_mm": estimated_length_mm,
        "confidence_score": confidence_score,
        "confidence_label": confidence_label,
        "warnings": unique_warnings,
        "message": "OpenCV 후보 추정값입니다. 수동 확인 후 저장하세요.",
        "is_estimate": True,
        "analysis_method": analysis_method,
        "centerline_points": centerline_points,
        "overlay_image_base64": overlay_b64,
        "meta": {
            "contour_area": float(selection_meta.get("area", 0)),
            "elongation": float(selection_meta.get("elongation", 0)),
            "component_count": component_count,
            "fill_ratio": fill_ratio,
            "skeleton_ok": bool(sk_ok),
            "length_method": analysis_method,
            "analysis_method": analysis_method,
            "skeleton_length": round(float(skel_len), 2),
            "pca_projection_length": (
                round(float(pca_info["length_px"]), 2) if pca_info else None
            ),
            "min_area_rect_long_side": (
                round(float(rect_info["length_px"]), 2) if rect_info else None
            ),
            "bounding_box_long_side": (
                round(float(bbox_info["length_px"]), 2) if bbox_info else None
            ),
            "skeleton_pixels": int(np.count_nonzero(skeleton)) if skeleton is not None else 0,
            "centerline_point_count": len(centerline_points),
            "skimage": _HAS_SKIMAGE,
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


def _build_candidate_mask(crop_bgr: np.ndarray) -> np.ndarray:
    """CLAHE + blur + adaptive/Canny/Otsu, then strong morphology to bridge gaps."""
    gray = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    try:
        blurred = cv2.bilateralFilter(enhanced, d=7, sigmaColor=50, sigmaSpace=50)
    except cv2.error:
        blurred = cv2.GaussianBlur(enhanced, (5, 5), 0)

    adaptive = cv2.adaptiveThreshold(
        blurred,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY_INV,
        21,
        5,
    )
    edges = cv2.Canny(blurred, 35, 110)
    _, otsu = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    # Bright bead accents relative to local background
    local = cv2.GaussianBlur(enhanced, (21, 21), 0)
    bright = (
        (enhanced.astype(np.int16) - local.astype(np.int16)) > 18
    ).astype(np.uint8) * 255

    candidate = cv2.bitwise_or(adaptive, edges)
    candidate = cv2.bitwise_or(candidate, otsu)
    candidate = cv2.bitwise_or(candidate, bright)

    # Strong close to reconnect broken bead fragments
    k_soft = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    k_med = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    k_strong = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))

    closed = cv2.morphologyEx(candidate, cv2.MORPH_CLOSE, k_med, iterations=3)
    closed = cv2.morphologyEx(closed, cv2.MORPH_CLOSE, k_strong, iterations=2)
    # Light open to drop speckles after bridging
    opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, k_soft, iterations=1)
    # One more mild close to heal open( ) nicks
    opened = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, k_med, iterations=1)
    return opened


def _select_weld_candidate(
    binary: np.ndarray,
    roi_w: int,
    roi_h: int,
) -> tuple[np.ndarray | None, np.ndarray | None, dict[str, float]]:
    """Score CCs: prefer elongated, central, mid-sized, directional blobs."""
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(
        binary, connectivity=8
    )
    candidates = 0
    best_label = -1
    best_score = -1e9
    best_meta: dict[str, float] = {"component_count": 0.0}
    roi_area = max(1, roi_w * roi_h)
    cx_roi = roi_w / 2.0
    cy_roi = roi_h / 2.0
    min_area = max(30.0, roi_area * 0.0025)

    for label_id in range(1, num_labels):
        area = float(stats[label_id, cv2.CC_STAT_AREA])
        if area < min_area:
            continue

        component_mask = (labels == label_id).astype(np.uint8) * 255
        contours, _ = cv2.findContours(
            component_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE
        )
        if not contours:
            continue
        contour = max(contours, key=cv2.contourArea)
        rect = cv2.minAreaRect(contour)
        (rw, rh) = rect[1]
        major = float(max(rw, rh, 1e-3))
        minor = float(max(min(rw, rh), 1e-3))
        elongation = major / minor
        if elongation < 1.25 and area < roi_area * 0.05:
            continue

        candidates += 1
        fill_ratio = area / roi_area
        cxy = centroids[label_id]
        dist = math.hypot(float(cxy[0]) - cx_roi, float(cxy[1]) - cy_roi)
        dist_norm = dist / (math.hypot(roi_w, roi_h) / 2.0 + 1e-6)

        score = 0.0
        score += min(elongation, 12.0) * 20.0
        score += min(area / min_area, 10.0) * 3.5
        score -= dist_norm * 28.0
        if fill_ratio > 0.38:
            score -= (fill_ratio - 0.38) * 90.0
        if fill_ratio > 0.55:
            score -= 45.0
        if minor > max(roi_w, roi_h) * 0.48:
            score -= 35.0
        if major < 14:
            score -= 22.0
        # Directionality bonus
        if elongation >= 2.5:
            score += 12.0

        if score > best_score:
            best_score = score
            best_label = label_id
            best_meta = {
                "area": area,
                "elongation": float(elongation),
                "major": major,
                "minor": minor,
                "fill_ratio": float(fill_ratio),
                "center_dist_norm": float(dist_norm),
                "component_count": 0.0,
            }

    best_meta["component_count"] = float(candidates)
    if best_label < 0:
        return None, None, best_meta

    mask = (labels == best_label).astype(np.uint8) * 255
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k, iterations=2)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return None, None, best_meta
    contour = max(contours, key=cv2.contourArea)
    return mask, contour, best_meta


def _extract_skeleton(mask: np.ndarray) -> tuple[np.ndarray, bool]:
    binary = mask > 0
    if not np.any(binary):
        return np.zeros_like(mask), False

    if _HAS_SKIMAGE:
        sk = _sk_skeletonize(binary)
        skeleton = sk.astype(np.uint8) * 255
    else:
        skeleton = _morphological_skeleton(mask)

    count = int(np.count_nonzero(skeleton))
    return skeleton, count >= 5


def _morphological_skeleton(mask: np.ndarray) -> np.ndarray:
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


def _skeleton_neighbors() -> list[tuple[int, int]]:
    return [
        (-1, -1),
        (0, -1),
        (1, -1),
        (-1, 0),
        (1, 0),
        (-1, 1),
        (0, 1),
        (1, 1),
    ]


def _skeleton_polyline_length(skeleton: np.ndarray) -> tuple[float, list[tuple[int, int]]]:
    ys, xs = np.where(skeleton > 0)
    if len(xs) < 2:
        return float(len(xs)), [(int(xs[0]), int(ys[0]))] if len(xs) else []

    points = set(zip(xs.tolist(), ys.tolist()))
    neighbors = _skeleton_neighbors()
    length = 0.0
    for px, py in points:
        for dx, dy in neighbors:
            nx, ny = px + dx, py + dy
            if (nx, ny) not in points:
                continue
            if (nx, ny) <= (px, py):
                continue
            length += 1.0 if dx == 0 or dy == 0 else math.sqrt(2.0)

    endpoints: list[tuple[int, int]] = []
    for px, py in points:
        deg = sum(1 for dx, dy in neighbors if (px + dx, py + dy) in points)
        if deg <= 1:
            endpoints.append((px, py))

    if length <= 0:
        length = float(len(points))
    return length, endpoints


def _longest_skeleton_path(
    skeleton: np.ndarray,
    endpoints: list[tuple[int, int]],
) -> list[tuple[int, int]]:
    """BFS between endpoint pairs; return the longest pixel path."""
    ys, xs = np.where(skeleton > 0)
    if len(xs) == 0:
        return []
    points = set(zip(xs.tolist(), ys.tolist()))
    neighbors = _skeleton_neighbors()

    seeds = endpoints[:]
    if len(seeds) < 2:
        # Fall back: extreme pixels by row/col
        pts = list(points)
        seeds = [
            min(pts, key=lambda p: p[0] + p[1]),
            max(pts, key=lambda p: p[0] + p[1]),
        ]

    def bfs(start: tuple[int, int]) -> tuple[tuple[int, int], list[tuple[int, int]]]:
        prev: dict[tuple[int, int], tuple[int, int] | None] = {start: None}
        q: deque[tuple[int, int]] = deque([start])
        farthest = start
        while q:
            cur = q.popleft()
            farthest = cur
            for dx, dy in neighbors:
                nxt = (cur[0] + dx, cur[1] + dy)
                if nxt in points and nxt not in prev:
                    prev[nxt] = cur
                    q.append(nxt)
        path: list[tuple[int, int]] = []
        node: tuple[int, int] | None = farthest
        while node is not None:
            path.append(node)
            node = prev[node]
        path.reverse()
        return farthest, path

    # Two-pass diameter approximation on skeleton graph
    _, path1 = bfs(seeds[0])
    if not path1:
        return []
    _, best_path = bfs(path1[-1])
    return best_path


def _sample_path_points(
    path: list[tuple[int, int]],
    max_points: int = 8,
) -> list[tuple[float, float]]:
    if not path:
        return []
    if len(path) <= max_points:
        return [(float(x), float(y)) for x, y in path]
    idxs = np.linspace(0, len(path) - 1, num=max_points, dtype=int)
    return [(float(path[i][0]), float(path[i][1])) for i in idxs]


def _pca_projection_length(mask: np.ndarray) -> dict[str, Any] | None:
    ys, xs = np.where(mask > 0)
    if len(xs) < 12:
        return None

    pts = np.column_stack([xs.astype(np.float64), ys.astype(np.float64)])
    mean = pts.mean(axis=0)
    centered = pts - mean
    cov = np.cov(centered, rowvar=False)
    if cov.shape != (2, 2):
        return None
    eigvals, eigvecs = np.linalg.eigh(cov)
    order = int(np.argmax(eigvals))
    direction = eigvecs[:, order]
    norm = float(np.linalg.norm(direction))
    if norm < 1e-9:
        return None
    direction = direction / norm

    projections = centered @ direction
    p5, p95 = np.percentile(projections, [5.0, 95.0])
    length_pct = float(abs(p95 - p5))
    pmin, pmax = float(np.min(projections)), float(np.max(projections))
    length_full = abs(pmax - pmin)
    # Prefer robust percentile span; fall back if tiny
    length = length_pct if length_pct >= 5 else length_full

    end_a = mean + direction * p5
    end_b = mean + direction * p95
    mid = mean + direction * ((p5 + p95) / 2.0)

    return {
        "length_px": float(length),
        "direction": (float(direction[0]), float(direction[1])),
        "mean": (float(mean[0]), float(mean[1])),
        "endpoints": [
            (int(round(end_a[0])), int(round(end_a[1]))),
            (int(round(end_b[0])), int(round(end_b[1]))),
        ],
        "sample_points": [
            (float(end_a[0]), float(end_a[1])),
            (float(mid[0]), float(mid[1])),
            (float(end_b[0]), float(end_b[1])),
        ],
        "p5": float(p5),
        "p95": float(p95),
    }


def _min_area_rect_length(contour: np.ndarray) -> dict[str, Any] | None:
    rect = cv2.minAreaRect(contour)
    major = float(max(rect[1]))
    if major < 5:
        return None
    box = cv2.boxPoints(rect)
    idxs = np.argsort(box[:, 0] + box[:, 1])
    endpoints = [
        (int(box[idxs[0]][0]), int(box[idxs[0]][1])),
        (int(box[idxs[-1]][0]), int(box[idxs[-1]][1])),
    ]
    return {"length_px": major, "endpoints": endpoints}


def _bbox_long_side_length(contour: np.ndarray) -> dict[str, Any] | None:
    bx, by, bw, bh = cv2.boundingRect(contour)
    long_side = float(max(bw, bh))
    if long_side < 5:
        return None
    if bw >= bh:
        endpoints = [(bx, by + bh // 2), (bx + bw, by + bh // 2)]
    else:
        endpoints = [(bx + bw // 2, by), (bx + bw // 2, by + bh)]
    return {"length_px": long_side, "endpoints": endpoints}


def _choose_length_estimate(
    *,
    skeleton_ok: bool,
    skeleton_length: float,
    skeleton_endpoints: list[tuple[int, int]],
    pca: dict[str, Any] | None,
    rect: dict[str, Any] | None,
    bbox: dict[str, Any] | None,
    contour: np.ndarray,
    mask: np.ndarray,
) -> dict[str, Any]:
    pca_len = float(pca["length_px"]) if pca else 0.0
    # Skeleton considered well connected if it captures most of the PCA span
    skeleton_connected = (
        skeleton_ok
        and skeleton_length >= 8
        and (pca_len <= 0 or skeleton_length >= pca_len * 0.58)
    )

    if skeleton_connected:
        return {
            "length_px": skeleton_length,
            "method": "skeleton",
            "endpoints": skeleton_endpoints[:2],
            "used_pca_for_broken_skeleton": False,
        }

    if pca is not None and pca_len >= 5:
        used_broken = skeleton_ok and skeleton_length > 0 and skeleton_length < pca_len * 0.58
        return {
            "length_px": pca_len,
            "method": "pca_projection",
            "endpoints": pca["endpoints"],
            "used_pca_for_broken_skeleton": used_broken,
        }

    if rect is not None:
        return {
            "length_px": float(rect["length_px"]),
            "method": "min_area_rect",
            "endpoints": rect["endpoints"],
            "used_pca_for_broken_skeleton": False,
        }

    if bbox is not None:
        return {
            "length_px": float(bbox["length_px"]),
            "method": "fallback",
            "endpoints": bbox["endpoints"],
            "used_pca_for_broken_skeleton": False,
        }

    peri = float(cv2.arcLength(contour, True))
    return {
        "length_px": max(peri / 2.0, float(np.count_nonzero(mask) ** 0.5)),
        "method": "fallback",
        "endpoints": [],
        "used_pca_for_broken_skeleton": False,
    }


def _build_centerline_points_local(
    *,
    mask: np.ndarray,
    skeleton: np.ndarray | None,
    skeleton_ok: bool,
    skeleton_endpoints: list[tuple[int, int]],
    pca: dict[str, Any] | None,
) -> list[tuple[float, float]]:
    # Prefer sampled skeleton path when reasonably connected
    if skeleton is not None and skeleton_ok:
        path = _longest_skeleton_path(skeleton, skeleton_endpoints)
        if len(path) >= 2:
            skel_len, _ = _skeleton_polyline_length(skeleton)
            pca_len = float(pca["length_px"]) if pca else 0.0
            if pca_len <= 0 or skel_len >= pca_len * 0.5:
                samples = _sample_path_points(path, max_points=8)
                if len(samples) >= 2:
                    return samples

    if pca is not None:
        samples = list(pca.get("sample_points") or [])
        # Expand to 5 points along principal axis
        if pca.get("direction") and pca.get("mean") is not None:
            direction = np.array(pca["direction"], dtype=np.float64)
            mean = np.array(pca["mean"], dtype=np.float64)
            p5 = float(pca["p5"])
            p95 = float(pca["p95"])
            ts = np.linspace(p5, p95, num=5)
            samples = [(float((mean + direction * t)[0]), float((mean + direction * t)[1])) for t in ts]
        if len(samples) >= 2:
            # Clamp into mask bounds approximately
            h, w = mask.shape[:2]
            clamped = [
                (float(np.clip(sx, 0, w - 1)), float(np.clip(sy, 0, h - 1)))
                for sx, sy in samples
            ]
            return clamped

    # Last resort: bbox mid-line
    ys, xs = np.where(mask > 0)
    if len(xs) < 2:
        return []
    if (xs.max() - xs.min()) >= (ys.max() - ys.min()):
        y_mid = float(np.median(ys))
        return [(float(xs.min()), y_mid), (float(xs.max()), y_mid)]
    x_mid = float(np.median(xs))
    return [(x_mid, float(ys.min())), (x_mid, float(ys.max()))]


def _mask_quality_score(
    *,
    mask: np.ndarray,
    meta: dict[str, float],
    roi_w: int,
    roi_h: int,
    skeleton_ok: bool,
    analysis_method: str,
) -> int:
    roi_area = max(1, roi_w * roi_h)
    fill = float(np.count_nonzero(mask)) / roi_area
    elongation = float(meta.get("elongation", 1.0))
    components = float(meta.get("component_count", 1.0))

    score = 48.0
    if 0.008 <= fill <= 0.28:
        score += 18
    elif fill > 0.45:
        score -= 22
    else:
        score -= 4

    if elongation >= 3.5:
        score += 16
    elif elongation >= 2.2:
        score += 9
    elif elongation < 1.5:
        score -= 14

    if components >= 4:
        score -= 14
    elif components >= 3:
        score -= 8
    elif components >= 2:
        score -= 4

    if skeleton_ok and analysis_method == "skeleton":
        score += 10
    elif analysis_method == "pca_projection":
        score += 4
    elif analysis_method == "min_area_rect":
        score -= 2
    else:
        score -= 12

    return int(max(0, min(100, round(score))))


def _confidence_from_scores(
    *,
    mask_quality_score: int,
    pixel_length: float,
    roi_w: int,
    roi_h: int,
    component_count: int,
    elongation: float,
    fill_ratio: float,
    skeleton_ok: bool,
    analysis_method: str,
    has_calibration: bool,
    centerline_count: int,
) -> tuple[int, str]:
    """Conservative labels: never advertise ROI OpenCV as trusted auto measure."""
    score = mask_quality_score * 0.52
    diag = math.hypot(roi_w, roi_h)

    if 15 <= pixel_length <= diag * 0.95:
        score += 10
    elif pixel_length < 10:
        score -= 16
    elif pixel_length > diag * 1.1:
        score -= 14

    if elongation >= 3.0:
        score += 7
    elif elongation < 1.6:
        score -= 10

    if component_count >= 3:
        score -= 12
    elif component_count >= 2:
        score -= 5
    if fill_ratio > 0.4:
        score -= 10

    if skeleton_ok and analysis_method == "skeleton":
        score += 8
    elif analysis_method == "pca_projection":
        score += 3
    elif analysis_method == "fallback":
        score -= 12

    if centerline_count >= 2:
        score += 3
    else:
        score -= 8

    if has_calibration:
        score += 3
    else:
        score -= 8

    # Cap confidence — OpenCV heuristic only
    final = int(max(0, min(88, round(score))))

    if final >= 85:
        label = "참고 가능"
    elif final >= 70:
        label = "수동 확인 권장"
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
        "engine": "opencv_roi_centerline",
        "roi": roi,
        "mask_quality_score": 15,
        "estimated_pixel_length": 0.0,
        "estimated_length_mm": None,
        "confidence_score": 20,
        "confidence_label": "재측정 권장",
        "warnings": warnings,
        "message": "OpenCV 후보 추정값입니다. 수동 확인 후 저장하세요.",
        "is_estimate": True,
        "analysis_method": "fallback",
        "centerline_points": [],
        "overlay_image_base64": None,
        "meta": {
            "contour_area": 0.0,
            "elongation": 0.0,
            "component_count": 0,
            "skeleton_pixels": 0,
            "length_method": "none",
            "analysis_method": "fallback",
            "centerline_point_count": 0,
        },
    }


def _encode_overlay(
    crop_bgr: np.ndarray,
    *,
    mask: np.ndarray | None,
    skeleton: np.ndarray | None,
    centerline_local: list[tuple[float, float]] | None,
    length_px: float | None,
    analysis_method: str | None,
    endpoints: list[tuple[int, int]] | None = None,
) -> str:
    overlay = crop_bgr.copy()
    h, w = overlay.shape[:2]

    # ROI frame
    cv2.rectangle(overlay, (0, 0), (w - 1, h - 1), (60, 200, 90), 2)

    if mask is not None:
        tint = overlay.copy()
        tint[mask > 0] = (40, 170, 255)
        overlay = cv2.addWeighted(overlay, 0.58, tint, 0.42, 0)

    if skeleton is not None and np.count_nonzero(skeleton) > 0:
        overlay[skeleton > 0] = (255, 80, 40)

    # PCA / centerline polyline
    if centerline_local and len(centerline_local) >= 2:
        pts = np.array(
            [[int(round(px)), int(round(py))] for px, py in centerline_local],
            dtype=np.int32,
        )
        cv2.polylines(overlay, [pts], False, (0, 255, 255), 2, lineType=cv2.LINE_AA)
        for i, (cx, cy) in enumerate(pts):
            color = (0, 255, 180) if i in (0, len(pts) - 1) else (255, 220, 60)
            cv2.circle(overlay, (int(cx), int(cy)), 4, color, -1, lineType=cv2.LINE_AA)

    if endpoints:
        for i, (ex, ey) in enumerate(endpoints[:2]):
            color = (0, 220, 255) if i == 0 else (0, 120, 255)
            cv2.circle(overlay, (int(ex), int(ey)), 5, color, -1, lineType=cv2.LINE_AA)
            cv2.circle(overlay, (int(ex), int(ey)), 5, (20, 20, 20), 1, lineType=cv2.LINE_AA)

    label = "candidate"
    if length_px is not None:
        method_tag = analysis_method or "?"
        label = f"est {length_px:.1f}px ({method_tag})"
    cv2.putText(
        overlay,
        label,
        (8, 20),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (255, 255, 255),
        2,
        cv2.LINE_AA,
    )
    cv2.putText(
        overlay,
        label,
        (8, 20),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (25, 25, 25),
        1,
        cv2.LINE_AA,
    )
    cv2.putText(
        overlay,
        "review manually",
        (8, h - 10),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.4,
        (240, 240, 240),
        1,
        cv2.LINE_AA,
    )

    ok, buf = cv2.imencode(".png", overlay)
    if not ok:
        return ""
    return base64.b64encode(buf.tobytes()).decode("ascii")
