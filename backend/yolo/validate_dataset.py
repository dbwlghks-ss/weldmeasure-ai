#!/usr/bin/env python3
"""Validate WeldMeasure AI YOLO segmentation dataset layout and label format.

Usage (from repo root):
  python backend/yolo/validate_dataset.py
  python backend/yolo/validate_dataset.py --dataset datasets/weld-seg
"""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass, field
from pathlib import Path


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
EXPECTED_CLASS_ID = 0


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def resolve_dataset_root(dataset_arg: str | None) -> Path:
    root = project_root()
    if not dataset_arg:
        return (root / "datasets" / "weld-seg").resolve()
    path = Path(dataset_arg)
    if not path.is_absolute():
        cwd_candidate = (Path.cwd() / path).resolve()
        if cwd_candidate.exists() or path.parts[0] == "datasets":
            return cwd_candidate
        return (root / path).resolve()
    return path.resolve()


def rel_display(path: Path, base: Path) -> str:
    try:
        return path.resolve().relative_to(base.resolve()).as_posix()
    except ValueError:
        try:
            return path.resolve().relative_to(project_root()).as_posix()
        except ValueError:
            return path.as_posix()


@dataclass
class SplitStats:
    name: str
    images: int = 0
    labels: int = 0
    matched_pairs: int = 0
    missing_labels: int = 0
    orphan_labels: int = 0


@dataclass
class ValidationReport:
    dataset_root: Path
    train: SplitStats
    val: SplitStats
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return len(self.errors) == 0 and self.train.matched_pairs > 0


def list_images(directory: Path) -> dict[str, Path]:
    """stem -> path (if multiple extensions collide, first wins + warning via caller)."""
    result: dict[str, Path] = {}
    if not directory.is_dir():
        return result
    for path in sorted(directory.iterdir()):
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS:
            stem = path.stem
            if stem not in result:
                result[stem] = path
    return result


def list_labels(directory: Path) -> dict[str, Path]:
    result: dict[str, Path] = {}
    if not directory.is_dir():
        return result
    for path in sorted(directory.iterdir()):
        if path.is_file() and path.suffix.lower() == ".txt":
            result[path.stem] = path
    return result


def validate_label_content(
    label_path: Path,
    dataset_root: Path,
) -> list[str]:
    """Return error messages for a single YOLO-seg label file."""
    errors: list[str] = []
    display = rel_display(label_path, dataset_root)

    try:
        text = label_path.read_text(encoding="utf-8").strip()
    except OSError as exc:
        errors.append(f"Cannot read label file: {display} ({exc})")
        return errors

    if not text:
        errors.append(f"Empty label file: {display}")
        return errors

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue

        parts = line.split()
        where = f"{display}"

        if len(parts) < 7:
            # class + at least 3 points (6 coords)
            errors.append(
                f"Polygon must have at least 3 points: {where} "
                f"(line {line_no}, got {max(0, (len(parts) - 1) // 2)} point(s))",
            )
            continue

        try:
            class_id = int(float(parts[0]))
        except ValueError:
            errors.append(f"Invalid class_id (not a number): {where} (line {line_no})")
            continue

        if class_id != EXPECTED_CLASS_ID:
            errors.append(
                f"class_id must be {EXPECTED_CLASS_ID} (weld): {where} "
                f"(line {line_no}, got {class_id})",
            )

        coords_raw = parts[1:]
        if len(coords_raw) % 2 != 0:
            errors.append(
                f"Polygon coordinate count must be even (x,y pairs): {where} "
                f"(line {line_no}, got {len(coords_raw)} values)",
            )
            continue

        point_count = len(coords_raw) // 2
        if point_count < 3:
            errors.append(
                f"Polygon must have at least 3 points: {where} "
                f"(line {line_no}, got {point_count})",
            )

        try:
            coords = [float(v) for v in coords_raw]
        except ValueError:
            errors.append(
                f"Label has non-numeric coordinates: {where} (line {line_no})",
            )
            continue

        out_of_range = any(v < 0.0 or v > 1.0 for v in coords)
        if out_of_range:
            errors.append(f"Invalid coordinate range: {where} (line {line_no})")

    return errors


def validate_split(
    dataset_root: Path,
    split: str,
) -> tuple[SplitStats, list[str], list[str]]:
    images_dir = dataset_root / "images" / split
    labels_dir = dataset_root / "labels" / split
    stats = SplitStats(name=split)
    errors: list[str] = []
    warnings: list[str] = []

    if not images_dir.is_dir():
        errors.append(f"Missing directory: images/{split}")
    if not labels_dir.is_dir():
        errors.append(f"Missing directory: labels/{split}")

    images = list_images(images_dir)
    labels = list_labels(labels_dir)
    stats.images = len(images)
    stats.labels = len(labels)

    image_stems = set(images)
    label_stems = set(labels)
    matched = image_stems & label_stems
    missing = sorted(image_stems - label_stems)
    orphans = sorted(label_stems - image_stems)

    stats.matched_pairs = len(matched)
    stats.missing_labels = len(missing)
    stats.orphan_labels = len(orphans)

    for stem in missing:
        img = images[stem]
        errors.append(
            f"Missing label for image: {rel_display(img, dataset_root)}",
        )

    for stem in orphans:
        lbl = labels[stem]
        errors.append(
            f"Orphan label without image: {rel_display(lbl, dataset_root)}",
        )

    for stem in sorted(matched):
        errors.extend(validate_label_content(labels[stem], dataset_root))

    return stats, errors, warnings


def validate_dataset(dataset_root: Path) -> ValidationReport:
    report = ValidationReport(
        dataset_root=dataset_root,
        train=SplitStats(name="train"),
        val=SplitStats(name="val"),
    )

    if not dataset_root.is_dir():
        report.errors.append(f"Dataset directory not found: {dataset_root}")
        return report

    data_yaml = dataset_root / "data.yaml"
    if not data_yaml.is_file():
        report.warnings.append(
            f"data.yaml not found under {rel_display(dataset_root, project_root())}",
        )

    train_stats, train_errors, train_warnings = validate_split(
        dataset_root, "train"
    )
    val_stats, val_errors, val_warnings = validate_split(dataset_root, "val")

    report.train = train_stats
    report.val = val_stats
    report.errors.extend(train_errors)
    report.errors.extend(val_errors)
    report.warnings.extend(train_warnings)
    report.warnings.extend(val_warnings)

    if train_stats.matched_pairs == 0 and not any(
        "Dataset directory not found" in e for e in report.errors
    ):
        report.errors.append(
            "No matched train image/label pairs. "
            "Add files under images/train and labels/train with the same stem.",
        )

    if val_stats.images == 0 and train_stats.matched_pairs > 0:
        report.warnings.append(
            "val split has no images. Training may still run, "
            "but validation metrics will be limited.",
        )

    total_images = train_stats.images + val_stats.images
    if 0 < total_images < 10:
        report.warnings.append(
            f"Only {total_images} image(s) total. "
            "Recommend ≥10 for a smoke test, ≥30–50 for a portfolio demo.",
        )

    return report


def print_report(report: ValidationReport) -> None:
    display_root = rel_display(report.dataset_root, project_root())
    print(f"Dataset: {display_root}")
    print()

    for stats in (report.train, report.val):
        print(f"[{stats.name}]")
        print(f"images: {stats.images}")
        print(f"labels: {stats.labels}")
        print(f"matched pairs: {stats.matched_pairs}")
        print(f"missing labels: {stats.missing_labels}")
        print(f"orphan labels: {stats.orphan_labels}")
        print()

    print("Warnings:")
    if report.warnings:
        for warning in report.warnings:
            print(f"- {warning}")
    else:
        print("- 없음")
    print()

    if report.errors:
        print("Errors:")
        for err in report.errors:
            print(f"- {err}")
        print()

    print("Result:")
    if report.ok:
        print("Dataset is ready for YOLO segmentation training.")
    else:
        print("Dataset is NOT ready. Fix the errors above before training.")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Validate YOLO segmentation dataset under datasets/weld-seg",
    )
    parser.add_argument(
        "--dataset",
        type=str,
        default="datasets/weld-seg",
        help="Dataset root directory (default: datasets/weld-seg)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    args = parse_args(argv)
    dataset_root = resolve_dataset_root(args.dataset)
    report = validate_dataset(dataset_root)
    print_report(report)
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
