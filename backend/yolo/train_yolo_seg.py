#!/usr/bin/env python3
"""YOLO segmentation training helper for WeldMeasure AI.

Does not start training unless you run this script yourself.
FastAPI is intentionally not connected yet.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def project_root() -> Path:
    # backend/yolo/train_yolo_seg.py → repo root
    return Path(__file__).resolve().parents[2]


def count_files(directory: Path, extensions: set[str]) -> int:
    if not directory.is_dir():
        return 0
    return sum(
        1
        for path in directory.iterdir()
        if path.is_file() and path.suffix.lower() in extensions
    )


def resolve_data_yaml(data_arg: str | None) -> Path:
    root = project_root()
    if data_arg:
        path = Path(data_arg)
        if not path.is_absolute():
            path = (Path.cwd() / path).resolve()
        return path
    return (root / "datasets" / "weld-seg" / "data.yaml").resolve()


def print_dataset_summary(data_yaml: Path) -> None:
    dataset_root = data_yaml.parent
    train_images = dataset_root / "images" / "train"
    train_labels = dataset_root / "labels" / "train"
    val_images = dataset_root / "images" / "val"
    val_labels = dataset_root / "labels" / "val"

    n_train_img = count_files(train_images, IMAGE_EXTENSIONS)
    n_train_lbl = count_files(train_labels, {".txt"})
    n_val_img = count_files(val_images, IMAGE_EXTENSIONS)
    n_val_lbl = count_files(val_labels, {".txt"})

    print("Dataset summary")
    print(f"  data.yaml     : {data_yaml}")
    print(f"  train images  : {n_train_img}  ({train_images})")
    print(f"  train labels  : {n_train_lbl}  ({train_labels})")
    print(f"  val images    : {n_val_img}  ({val_images})")
    print(f"  val labels    : {n_val_lbl}  ({val_labels})")

    if n_train_img == 0:
        print(
            "\n[경고] train 이미지가 없습니다. "
            "datasets/weld-seg/images/train 에 이미지를 넣고 "
            "같은 이름의 .txt 라벨을 labels/train 에 두세요.",
            file=sys.stderr,
        )
    if n_train_img > 0 and n_train_lbl == 0:
        print(
            "\n[경고] train 라벨(.txt)이 없습니다. "
            "이미지와 동일한 파일명(확장자만 .txt)으로 라벨을 배치하세요.",
            file=sys.stderr,
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Train a YOLO segmentation model on datasets/weld-seg",
    )
    parser.add_argument(
        "--data",
        type=str,
        default=None,
        help="Path to data.yaml (default: <repo>/datasets/weld-seg/data.yaml)",
    )
    parser.add_argument(
        "--model",
        type=str,
        default="yolo11n-seg.pt",
        help="Base segmentation model checkpoint (default: yolo11n-seg.pt)",
    )
    parser.add_argument("--epochs", type=int, default=30, help="Training epochs")
    parser.add_argument("--imgsz", type=int, default=640, help="Image size")
    parser.add_argument("--batch", type=int, default=4, help="Batch size")
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="Device: cpu, 0, 0,1, mps, or auto (default: cpu)",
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
        default="train",
        help="Run name under project (default: train)",
    )
    parser.add_argument(
        "--skip-validate",
        action="store_true",
        help="Skip dataset validation before training (not recommended)",
    )
    return parser.parse_args()


def run_pretrain_validation(dataset_dir: Path) -> int:
    """Run validate_dataset checks; return 0 if OK else 1."""
    script_dir = Path(__file__).resolve().parent
    if str(script_dir) not in sys.path:
        sys.path.insert(0, str(script_dir))

    from validate_dataset import print_report, validate_dataset

    print("=" * 60)
    print("Pre-train dataset validation")
    print("=" * 60)
    print(
        "Tip: you can also run this separately:\n"
        "  python backend/yolo/validate_dataset.py\n",
    )
    report = validate_dataset(dataset_dir)
    print_report(report)
    print("=" * 60)
    if not report.ok:
        print(
            "\nERROR: 데이터셋 검증에 실패했습니다. 학습을 중단합니다.\n"
            "  문제를 수정한 뒤 다시 실행하거나, "
            "(비권장) --skip-validate 로 검증을 건너뛸 수 있습니다.",
            file=sys.stderr,
        )
        return 1
    print("Dataset validation passed. Continuing to training…\n")
    return 0


def main() -> int:
    args = parse_args()
    data_yaml = resolve_data_yaml(args.data)

    if not data_yaml.is_file():
        print(
            "ERROR: data.yaml 을 찾을 수 없습니다.\n"
            f"  기대 경로: {data_yaml}\n"
            "  Frontend Dataset Builder로 라벨을 export한 뒤\n"
            "  datasets/weld-seg/ 아래에 이미지·라벨을 배치하세요.\n"
            "  자세한 내용: backend/yolo/README.md",
            file=sys.stderr,
        )
        return 1

    dataset_dir = data_yaml.parent
    for required in (
        dataset_dir / "images" / "train",
        dataset_dir / "labels" / "train",
    ):
        if not required.is_dir():
            print(
                f"ERROR: 필수 폴더가 없습니다: {required}\n"
                "  datasets/weld-seg 구조를 확인하세요.",
                file=sys.stderr,
            )
            return 1

    print_dataset_summary(data_yaml)

    if args.skip_validate:
        print(
            "\n[경고] --skip-validate: 데이터셋 검증을 건너뜁니다.\n"
            "  가능하면 학습 전에 실행하세요:\n"
            "  python backend/yolo/validate_dataset.py\n",
            file=sys.stderr,
        )
    else:
        status = run_pretrain_validation(dataset_dir)
        if status != 0:
            return status

    try:
        from ultralytics import YOLO
    except ImportError:
        print(
            "ERROR: ultralytics 가 설치되어 있지 않습니다.\n"
            "  cd backend\n"
            "  pip install -r requirements.txt\n"
            "  (torch는 ultralytics 의존성으로 함께 설치됩니다)",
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

    print("\nStarting YOLO segmentation training…")
    print(f"  model   : {args.model}")
    print(f"  epochs  : {args.epochs}")
    print(f"  imgsz   : {args.imgsz}")
    print(f"  batch   : {args.batch}")
    print(f"  device  : {device if device is not None else 'auto'}")
    print(f"  project : {project_dir}")
    print(f"  name    : {args.name}")

    model = YOLO(args.model)
    results = model.train(
        data=str(data_yaml),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        project=str(project_dir),
        name=args.name,
    )

    # Ultralytics returns a Results-like object; save_dir is the run folder.
    save_dir = getattr(results, "save_dir", None)
    if save_dir is None:
        save_dir = project_dir / args.name

    save_dir = Path(save_dir)
    best_pt = save_dir / "weights" / "best.pt"
    last_pt = save_dir / "weights" / "last.pt"

    print("\nTraining finished.")
    print(f"  run dir : {save_dir}")
    print(f"  best.pt : {best_pt if best_pt.is_file() else '(생성 예정/확인 필요)'}")
    print(f"  last.pt : {last_pt if last_pt.is_file() else '(생성 예정/확인 필요)'}")
    print(
        "\nNext: predict with\n"
        f"  python backend/yolo/predict_yolo_seg.py "
        f"--model {best_pt} --image <your_image.jpg>"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
