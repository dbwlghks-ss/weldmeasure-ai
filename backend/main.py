"""
WeldMeasure AI — FastAPI backend skeleton.

Provides health checks and an image-analyze stub so the React frontend
can later call a real vision pipeline (OpenCV / SAM / YOLO).
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from services.image_service import inspect_image_bytes, read_upload_bytes
from services.quality_service import analyze_quality_stub
from services.weld_service import detect_welds_stub

app = FastAPI(
    title="WeldMeasure AI Backend",
    description=(
        "CAD reference-scale weld measurement API skeleton. "
        "AI model endpoints are stubbed for future OpenCV / SAM / YOLO work."
    ),
    version="0.1.0",
)

# Allow local Vite frontend (and common alt ports) during development.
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


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness probe for local development and future hosting checks."""
    return {
        "status": "ok",
        "service": "weldmeasure-ai-backend",
        "stage": "skeleton",
    }


@app.post("/analyze-image")
async def analyze_image(
    file: UploadFile = File(..., description="Product photo to analyze later"),
) -> dict[str, Any]:
    """
    Accept an uploaded image and return stub analysis metadata.

    Real quality / weld detection will plug into the services layer later.
    """
    content = await read_upload_bytes(file)
    metadata = inspect_image_bytes(content, file.filename)
    quality = analyze_quality_stub(metadata)
    welds = detect_welds_stub(metadata)

    return {
        "status": "ok",
        "processing_status": "stubbed",
        "file": {
            "filename": metadata["filename"],
            "size_bytes": metadata["size_bytes"],
            "width": metadata["width"],
            "height": metadata["height"],
            "format": metadata["format"],
        },
        "quality": quality,
        "welds": welds,
        "message": metadata["message"],
    }


@app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "WeldMeasure AI backend is running.",
        "docs": "/docs",
        "health": "/health",
    }
