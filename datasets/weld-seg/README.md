# WeldMeasure AI — YOLO Segmentation Dataset (`weld-seg`)

학부 프로젝트용 용접부(weld) segmentation 데이터셋 폴더입니다.
아직 YOLO 학습 실행은 포함하지 않으며, Dataset Builder에서 export한 이미지·라벨을 이 구조에 맞게 배치합니다.

## 폴더 구조

```
datasets/weld-seg/
├── images/
│   ├── train/
│   └── val/
├── labels/
│   ├── train/
│   └── val/
├── metadata/
│   ├── train/
│   └── val/
├── data.yaml
└── README.md
```

## 배치 규칙 (권장: import 스크립트)

1. 프론트엔드 Dataset Builder에서 용접부 polygon을 라벨링합니다.
2. **YOLO 샘플 ZIP**을 다운로드합니다.
3. 프로젝트 루트에서 import 합니다.

```bash
python backend/yolo/import_sample.py --zip downloads/weld_001.zip --split train
```

4. 검증:

```bash
python backend/yolo/validate_dataset.py
```

### 수동 배치

- 이미지 → `images/train` 또는 `images/val`
- 같은 이름의 라벨 TXT → `labels/train` 또는 `labels/val`
- (선택) JSON → `metadata/train` 또는 `metadata/val`
- 이미지와 라벨 파일명(확장자 제외)은 반드시 일치해야 합니다.

예:
- `images/train/product_weld_01.jpg`
- `labels/train/product_weld_01.txt`
- `metadata/train/product_weld_01.json`

## data.yaml

클래스: `0: weld` (단일 클래스)

학습 시 Ultralytics 등에서 `data.yaml` 경로를 지정하면 됩니다.
(이 저장소에서는 YOLO 설치/학습을 실행하지 않습니다.)

## class map

| class_id | name |
| -------- | ---- |
| 0        | weld |
