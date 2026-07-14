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
├── data.yaml
└── README.md
```

## 배치 규칙

1. 프론트엔드 Dataset Builder에서 용접부 polygon을 라벨링합니다.
2. **YOLO 샘플 ZIP** 또는 개별 TXT/JSON을 다운로드합니다.
3. 이미지는 `images/train` 또는 `images/val`에 넣습니다.
4. 같은 이름의 라벨 TXT는 `labels/train` 또는 `labels/val`에 넣습니다.
5. 이미지와 라벨 파일명(확장자 제외)은 반드시 일치해야 합니다.

예:
- `images/train/product_weld_01.jpg`
- `labels/train/product_weld_01.txt`

## data.yaml

클래스: `0: weld` (단일 클래스)

학습 시 Ultralytics 등에서 `data.yaml` 경로를 지정하면 됩니다.
(이 저장소에서는 YOLO 설치/학습을 실행하지 않습니다.)

## class map

| class_id | name |
| -------- | ---- |
| 0        | weld |
