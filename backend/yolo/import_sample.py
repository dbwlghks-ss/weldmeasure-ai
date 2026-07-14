#!/usr/bin/env python3
"""Import a Frontend YOLO sample ZIP into datasets/weld-seg.

Expected ZIP layouts (either works):

  sample-name/
  ├── images/sample-name.jpg
  ├── labels/sample-name.txt
  └── metadata/sample-name.json

  or flat:
  sample-name.jpg + sample-name.txt + sample-name.json

Usage (from repo root):
  python backend/yolo/import_sample.py --zip downloads/weld_001.zip --split train
  python backend/yolo/import_sample.py --zip downloads/weld_010.zip --split val --overwrite
"""

from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

# Allow `python backend/yolo/import_sample.py` from repo root
_SCRIPT_DIR = Path(__file__).resolve().parent
if str(_SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPT_DIR))

from validate_dataset import (  # noqa: E402
    IMAGE_EXTENSIONS,
    project_root,
    rel_display,
    resolve_dataset_root,
)


class SampleImportError(Exception):
    """User-facing import failure."""


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Import a YOLO sample ZIP into datasets/weld-seg",
    )
    parser.add_argument(
        "--zip",
        required=True,
        type=str,
        help="Path to YOLO sample ZIP from Frontend Dataset Builder",
    )
    parser.add_argument(
        "--split",
        type=str,
        default="train",
        choices=("train", "val"),
        help="Target split: train or val (default: train)",
    )
    parser.add_argument(
        "--dataset",
        type=str,
        default="datasets/weld-seg",
        help="Dataset root (default: datasets/weld-seg)",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite existing image/label/metadata with the same stem",
    )
    return parser.parse_args(argv)


def resolve_zip_path(zip_arg: str) -> Path:
    path = Path(zip_arg)
    if not path.is_absolute():
        cwd_path = (Path.cwd() / path).resolve()
        if cwd_path.is_file():
            return cwd_path
        root_path = (project_root() / path).resolve()
        if root_path.is_file():
            return root_path
        return cwd_path
    return path.resolve()


def _normalize_member_name(name: str) -> str:
    return name.replace("\\", "/").lstrip("/")


def _classify_members(
    names: list[str],
) -> tuple[list[str], list[str], list[str]]:
    """Return (image_members, label_members, meta_members)."""
    images: list[str] = []
    labels: list[str] = []
    metas: list[str] = []

    for raw in names:
        name = _normalize_member_name(raw)
        if not name or name.endswith("/"):
            continue
        path = Path(name)
        suffix = path.suffix.lower()
        parts_lower = [p.lower() for p in path.parts]

        if suffix in IMAGE_EXTENSIONS:
            images.append(name)
            continue
        if suffix == ".txt":
            # Skip placeholder / readme style
            if "missing_image" in path.name.lower():
                continue
            labels.append(name)
            continue
        if suffix == ".json":
            metas.append(name)
            continue
        _ = parts_lower  # reserved for future folder heuristics

    def prefer_folder(members: list[str], folder: str) -> list[str]:
        in_folder = [
            m
            for m in members
            if folder in [p.lower() for p in Path(m).parts]
        ]
        return in_folder if in_folder else members

    images = prefer_folder(images, "images")
    labels = prefer_folder(labels, "labels")
    metas = prefer_folder(metas, "metadata")
    return images, labels, metas


def _pick_one(members: list[str], kind: str) -> str:
    if not members:
        raise SampleImportError(f"ZIP에 {kind} 파일이 없습니다.")
    if len(members) > 1:
        # Prefer the shortest path (usually sample-name/images/x.ext)
        members = sorted(members, key=lambda m: (len(Path(m).parts), m))
    return members[0]


def _sample_stem(image_name: str, label_name: str) -> str:
    img_stem = Path(image_name).stem
    lbl_stem = Path(label_name).stem
    if img_stem != lbl_stem:
        # Prefer image stem; warn via return of image stem and leave check to caller
        return img_stem
    return img_stem


def ensure_split_dirs(dataset_root: Path, split: str) -> dict[str, Path]:
    dirs = {
        "images": dataset_root / "images" / split,
        "labels": dataset_root / "labels" / split,
        "metadata": dataset_root / "metadata" / split,
    }
    for d in dirs.values():
        d.mkdir(parents=True, exist_ok=True)
    return dirs


def import_sample(
    *,
    zip_path: Path,
    dataset_root: Path,
    split: str,
    overwrite: bool,
) -> dict[str, Path | None]:
    if not zip_path.is_file():
        raise SampleImportError(f"ZIP 파일을 찾을 수 없습니다: {zip_path}")
    if zip_path.suffix.lower() != ".zip":
        raise SampleImportError(f"ZIP 파일이 아닙니다: {zip_path}")
    if split not in ("train", "val"):
        raise SampleImportError(f"split은 train 또는 val 이어야 합니다 (got {split})")

    if not zipfile.is_zipfile(zip_path):
        raise SampleImportError(f"유효한 ZIP이 아닙니다: {zip_path}")

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        image_members, label_members, meta_members = _classify_members(names)

        if not image_members:
            raise SampleImportError(
                "ZIP에 이미지가 없습니다 "
                f"({', '.join(sorted(IMAGE_EXTENSIONS))} 지원).",
            )
        if not label_members:
            raise SampleImportError("ZIP에 라벨 TXT 파일이 없습니다.")

        image_member = _pick_one(image_members, "이미지")
        label_member = _pick_one(label_members, "라벨 TXT")
        meta_member = _pick_one(meta_members, "metadata JSON") if meta_members else None

        stem = _sample_stem(image_member, label_member)
        if Path(image_member).stem != Path(label_member).stem:
            print(
                f"[경고] 이미지 stem({Path(image_member).stem})과 "
                f"라벨 stem({Path(label_member).stem})이 다릅니다. "
                f"출력 파일명은 이미지 기준으로 '{stem}' 를 사용합니다.",
                file=sys.stderr,
            )

        img_ext = Path(image_member).suffix.lower()
        if img_ext not in IMAGE_EXTENSIONS:
            raise SampleImportError(f"지원하지 않는 이미지 확장자: {img_ext}")

        dirs = ensure_split_dirs(dataset_root, split)
        dest_image = dirs["images"] / f"{stem}{img_ext}"
        dest_label = dirs["labels"] / f"{stem}.txt"
        dest_meta = dirs["metadata"] / f"{stem}.json" if meta_member else None

        conflicts = [
            p
            for p in (dest_image, dest_label, dest_meta)
            if p is not None and p.exists()
        ]
        if conflicts and not overwrite:
            listed = ", ".join(rel_display(p, project_root()) for p in conflicts)
            raise SampleImportError(
                "같은 이름 파일이 이미 있습니다. "
                f"--overwrite 로 덮어쓰거나 다른 sample 이름을 사용하세요.\n"
                f"  충돌: {listed}",
            )

        with tempfile.TemporaryDirectory(prefix="weld_import_") as tmp:
            tmp_dir = Path(tmp)

            def extract(member: str, dest: Path) -> None:
                # Extract to temp then copy (safer path handling)
                extracted = zf.extract(member, path=tmp_dir)
                src = Path(extracted)
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dest)

            extract(image_member, dest_image)
            extract(label_member, dest_label)
            if meta_member and dest_meta is not None:
                extract(meta_member, dest_meta)

    return {
        "image": dest_image,
        "label": dest_label,
        "metadata": dest_meta if meta_member else None,
    }


def print_result(
    *,
    paths: dict[str, Path | None],
    meta_missing: bool,
) -> None:
    print("Imported YOLO sample:")
    for key in ("image", "label", "metadata"):
        path = paths.get(key)
        if path is None:
            if key == "metadata" and meta_missing:
                print("- metadata: (없음 — 경고만, 학습에는 필수 아님)")
            continue
        print(f"- {key}: {rel_display(path, project_root())}")
    print()
    print("Next:")
    print("python backend/yolo/validate_dataset.py")


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    args = parse_args(argv)
    zip_path = resolve_zip_path(args.zip)
    dataset_root = resolve_dataset_root(args.dataset)

    try:
        # Probe zip for metadata warning before import finishes messaging
        meta_missing = False
        if zip_path.is_file() and zipfile.is_zipfile(zip_path):
            with zipfile.ZipFile(zip_path, "r") as zf:
                _, _, metas = _classify_members(zf.namelist())
                meta_missing = len(metas) == 0
                if meta_missing:
                    print(
                        "[경고] ZIP에 metadata JSON이 없습니다. "
                        "이미지·라벨만 import합니다.",
                        file=sys.stderr,
                    )

        paths = import_sample(
            zip_path=zip_path,
            dataset_root=dataset_root,
            split=args.split,
            overwrite=bool(args.overwrite),
        )
    except SampleImportError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    except zipfile.BadZipFile as exc:
        print(f"ERROR: ZIP을 읽을 수 없습니다: {exc}", file=sys.stderr)
        return 1

    print_result(paths=paths, meta_missing=meta_missing)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
