#!/usr/bin/env python3
"""YOLO segmentation prediction helper for WeldMeasure AI.

Standalone CLI — not wired to FastAPI yet.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run YOLO segmentation prediction on a single image",
    )
    parser.add_argument(
        "--model",
        type=str,
        default="runs/segment/train/weights/best.pt",
        help="Path to trained weights (default: runs/segment/train/weights/best.pt)",
    )
    parser.add_argument(
        "--image",
        type=str,
        required=True,
        help="Path to input image (required)",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.25,
        help="Confidence threshold (default: 0.25)",
    )
    parser.add_argument(
        "--save",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Save prediction visualization (default: True; use --no-save to disable)",
    )
    parser.add_argument(
        "--project",
        type=str,
        default=None,
        help="Ultralytics project dir (default: <repo>/runs/segment)",
    )
    parser.add_argument(
        "--name",
        type=str,
        default="predict",
        help="Run name under project (default: predict)",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="Device: cpu, 0, mps, or auto (default: cpu)",
    )
    return parser.parse_args()


def resolve_path(path_str: str) -> Path:
    path = Path(path_str)
    if path.is_absolute():
        return path
    # Prefer path relative to cwd; also try repo root for default model paths.
    cwd_candidate = (Path.cwd() / path).resolve()
    if cwd_candidate.exists():
        return cwd_candidate
    root_candidate = (project_root() / path).resolve()
    return root_candidate


def main() -> int:
    args = parse_args()

    image_path = resolve_path(args.image)
    if not image_path.is_file():
        print(
            f"ERROR: 이미지 파일을 찾을 수 없습니다: {args.image}\n"
            f"  해석된 경로: {image_path}",
            file=sys.stderr,
        )
        return 1

    model_path = resolve_path(args.model)
    if not model_path.is_file():
        print(
            "ERROR: 모델 가중치(best.pt 등)를 찾을 수 없습니다.\n"
            f"  지정 경로: {args.model}\n"
            f"  해석된 경로: {model_path}\n"
            "  먼저 train_yolo_seg.py 로 학습을 완료하세요.",
            file=sys.stderr,
        )
        return 1

    try:
        from ultralytics import YOLO
    except ImportError:
        print(
            "ERROR: ultralytics 가 설치되어 있지 않습니다.\n"
            "  cd backend\n"
            "  pip install -r requirements.txt",
            file=sys.stderr,
        )
        return 1

    root = project_root()
    project_dir = (
        Path(args.project).resolve()
        if args.project
        else (root / "runs" / "segment").resolve()
    )
    device = None if args.device.lower() == "auto" else args.device

    print("Running YOLO segmentation predict…")
    print(f"  model : {model_path}")
    print(f"  image : {image_path}")
    print(f"  conf  : {args.conf}")
    print(f"  save  : {args.save}")
    print(f"  device: {device if device is not None else 'auto'}")

    model = YOLO(str(model_path))
    results = model.predict(
        source=str(image_path),
        conf=args.conf,
        save=args.save,
        project=str(project_dir),
        name=args.name,
        device=device,
    )

    save_dir = None
    if results:
        save_dir = getattr(results[0], "save_dir", None)
    if save_dir is None:
        save_dir = project_dir / args.name

    save_dir = Path(save_dir)
    print("\nPrediction finished.")
    print(f"  result dir : {save_dir}")
    if args.save:
        print("  시각화 이미지가 위 폴더에 저장됩니다 (Ultralytics 기본 동작).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
