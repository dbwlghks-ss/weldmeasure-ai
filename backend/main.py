"""
WeldMeasure AI — FastAPI backend.

OpenCV image-quality analysis is live.
YOLO / SAM weld detection remains stubbed for a later phase.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.image_service import ImageDecodeError, load_upload_as_opencv
from services.quality_service import analyze_image_quality
from services.weld_service import detect_welds_stub

app = FastAPI(
    title="WeldMeasure AI Backend",
    description=(
        "CAD reference-scale weld measurement API. "
        "`POST /analyze-image` runs OpenCV MVP quality analysis. "
        "Automatic weld detection (YOLO/SAM) is not implemented yet."
    ),
    version="0.2.0",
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


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "weldmeasure-ai-backend"
    stage: str = "opencv-quality"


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
    """
    Accept an uploaded image and return OpenCV quality metrics.

    Weld detection remains a stub until YOLO/SAM is integrated.
    """
    try:
        loaded = await load_upload_as_opencv(file)
        quality_result = analyze_image_quality(loaded.bgr)
        weld_result = detect_welds_stub(loaded.to_file_info())
    except ImageDecodeError as exc:
        raise HTTPException(status_code=400, detail=exc.message) from exc
    except Exception as exc:  # noqa: BLE001 - surface unexpected decode/analysis failures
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


@app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "WeldMeasure AI backend is running.",
        "docs": "/docs",
        "health": "/health",
        "analyze_image": "POST /analyze-image",
    }
