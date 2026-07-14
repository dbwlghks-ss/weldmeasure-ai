"""
WeldMeasure AI — FastAPI backend.

OpenCV quality analysis + ROI semi-automatic weld candidate extraction.
YOLO / SAM remain future work.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.image_service import ImageDecodeError, load_upload_as_opencv
from services.quality_service import analyze_image_quality
from services.weld_service import (
    WeldRoiError,
    analyze_weld_roi,
    detect_welds_stub,
)

app = FastAPI(
    title="WeldMeasure AI Backend",
    description=(
        "CAD reference-scale weld measurement API. "
        "`POST /analyze-image` runs OpenCV quality analysis. "
        "`POST /analyze-weld-roi` extracts a semi-automatic weld candidate in ROI. "
        "Deep-learning segmentation (YOLO/SAM) is not implemented yet."
    ),
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class FileInfoModel(BaseModel):
    filename: str
    content_type: str | None = None
    size_bytes: int
    width: int
    height: int
    channels: int
    format: str | None = None


class QualityResultModel(BaseModel):
    status: Literal["ok"] = "ok"
    engine: str = "opencv"
    width: int
    height: int
    brightness: float = Field(..., description="Grayscale mean (0–255)")
    contrast: float = Field(..., description="Grayscale std deviation")
    sharpness: float = Field(..., description="Laplacian variance")
    brightness_score: int
    contrast_score: int
    sharpness_score: int
    resolution_score: int
    quality_score: int = Field(..., ge=0, le=100)
    quality_label: Literal["양호", "참고 가능", "재촬영 권장"]
    warnings: list[str]


class WeldResultModel(BaseModel):
    status: Literal["not_implemented"] = "not_implemented"
    detected_welds: list[Any] = Field(default_factory=list)
    count: int = 0
    message: str = "AI weld detection is not implemented yet"


class AnalyzeImageResponse(BaseModel):
    status: Literal["ok"] = "ok"
    processing_status: Literal["quality_analyzed"] = "quality_analyzed"
    file: FileInfoModel
    quality_result: QualityResultModel
    weld_result: WeldResultModel
    message: str


class RoiModel(BaseModel):
    x: int
    y: int
    width: int
    height: int


class PointModel(BaseModel):
    x: float
    y: float


class WeldRoiAnalyzeResponse(BaseModel):
    status: Literal["ok"] = "ok"
    processing_status: Literal["roi_analyzed"] = "roi_analyzed"
    engine: str = "opencv_roi"
    roi: RoiModel
    mask_quality_score: int
    estimated_pixel_length: float
    estimated_length_mm: float | None = None
    confidence_score: int
    confidence_label: Literal["신뢰 가능", "참고 가능", "수동 확인 권장", "재측정 권장"]
    warnings: list[str]
    message: str
    overlay_image_base64: str | None = None
    is_estimate: bool = True
    analysis_method: Literal[
        "skeleton", "pca_projection", "min_area_rect", "fallback"
    ] = "fallback"
    centerline_points: list[PointModel] = []
    # Reserved for future “save as W#” conversion on the frontend.
    savable_preview: dict[str, Any] | None = None


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "weldmeasure-ai-backend"
    stage: str = "opencv-roi"


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness probe for local development and hosting checks."""
    return HealthResponse()


@app.post(
    "/analyze-image",
    response_model=AnalyzeImageResponse,
    responses={
        400: {
            "description": "Invalid or undecodable image upload",
            "content": {
                "application/json": {
                    "example": {
                        "detail": "이미지를 디코딩할 수 없습니다. JPG/PNG 등 지원 형식을 확인해주세요."
                    }
                }
            },
        }
    },
)
async def analyze_image(
    file: UploadFile = File(..., description="Product photo for OpenCV quality analysis"),
) -> AnalyzeImageResponse:
    """Accept an uploaded image and return OpenCV quality metrics."""
    try:
        loaded = await load_upload_as_opencv(file)
        quality_result = analyze_image_quality(loaded.bgr)
        weld_result = detect_welds_stub(loaded.to_file_info())
    except ImageDecodeError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=500,
            detail=f"이미지 분석 중 오류가 발생했습니다: {exc}",
        ) from exc

    return AnalyzeImageResponse(
        file=FileInfoModel(**loaded.to_file_info()),
        quality_result=QualityResultModel(**quality_result),
        weld_result=WeldResultModel(**weld_result),
        message=(
            "OpenCV 품질 분석이 완료되었습니다. "
            "AI weld detection is not implemented yet."
        ),
    )


@app.post(
    "/analyze-weld-roi",
    response_model=WeldRoiAnalyzeResponse,
    responses={
        400: {
            "description": "Invalid image or ROI",
            "content": {
                "application/json": {
                    "example": {"detail": "ROI가 너무 작습니다. 용접부 주변을 더 넓게 지정해주세요."}
                }
            },
        }
    },
)
async def analyze_weld_roi_endpoint(
    file: UploadFile = File(..., description="Product photo"),
    roi_x: int = Form(..., description="ROI top-left x (image pixels)"),
    roi_y: int = Form(..., description="ROI top-left y (image pixels)"),
    roi_width: int = Form(..., description="ROI width (image pixels)"),
    roi_height: int = Form(..., description="ROI height (image pixels)"),
    mm_per_px: float | None = Form(
        None,
        description="Optional millimeters per pixel from frontend calibration",
    ),
) -> WeldRoiAnalyzeResponse:
    """
    Semi-automatic weld candidate extraction inside a user-specified ROI.

    Uses classical OpenCV heuristics (threshold/edges/morphology). Replaceable
    later by SAM/YOLO segmentation without changing the API shape.
    """
    try:
        loaded = await load_upload_as_opencv(file)
        result = analyze_weld_roi(
            loaded.bgr,
            roi_x=roi_x,
            roi_y=roi_y,
            roi_width=roi_width,
            roi_height=roi_height,
            mm_per_px=mm_per_px,
        )
    except ImageDecodeError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    except WeldRoiError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=500,
            detail=f"ROI 용접 분석 중 오류가 발생했습니다: {exc}",
        ) from exc

    savable_preview = {
        "suggested_label": "W?",
        "pixel_length": result["estimated_pixel_length"],
        "actual_length_mm": result["estimated_length_mm"],
        "confidence_score": result["confidence_score"],
        "confidence_label": result["confidence_label"],
        "source": "opencv_roi_preview",
        "ready_to_save": False,
        "note": "OpenCV 후보 추정값입니다. 수동 경로로 가져와 확인 후 저장하세요.",
        "centerline_points": result.get("centerline_points") or [],
        "analysis_method": result.get("analysis_method"),
    }

    centerline_raw = result.get("centerline_points") or []
    centerline_points = [
        PointModel(x=float(p["x"]), y=float(p["y"])) for p in centerline_raw
    ]

    return WeldRoiAnalyzeResponse(
        engine=result.get("engine", "opencv_roi"),
        roi=RoiModel(**result["roi"]),
        mask_quality_score=int(result["mask_quality_score"]),
        estimated_pixel_length=float(result["estimated_pixel_length"]),
        estimated_length_mm=result["estimated_length_mm"],
        confidence_score=int(result["confidence_score"]),
        confidence_label=result["confidence_label"],
        warnings=list(result["warnings"]),
        message=str(result["message"]),
        overlay_image_base64=result.get("overlay_image_base64") or None,
        is_estimate=bool(result.get("is_estimate", True)),
        analysis_method=result.get("analysis_method") or "fallback",
        centerline_points=centerline_points,
        savable_preview=savable_preview,
    )


@app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "WeldMeasure AI backend is running.",
        "docs": "/docs",
        "health": "/health",
        "analyze_image": "POST /analyze-image",
        "analyze_weld_roi": "POST /analyze-weld-roi",
    }
