# YOLO Segmentation (WeldMeasure AI)

이 폴더는 **별도 CLI 스크립트**로 YOLO segmentation 학습·예측을 실행하기 위한 곳입니다.  
**FastAPI에는 아직 연결되어 있지 않습니다.** (`/predict-weld-yolo` 등은 다음 단계)

## 데이터셋 구조

프로젝트 루트 기준:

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

`metadata/{train|val}` 에는 Frontend Dataset Builder ZIP의 JSON이 저장됩니다 (학습에 필수는 아님).

`data.yaml` 예시:

```yaml
path: ./datasets/weld-seg
train: images/train
val: images/val

names:
  0: weld
```

### 이미지·라벨 이름 규칙

- **이미지와 라벨 파일명은 확장자만 다르게 동일**해야 합니다.
- 예:
  - `images/train/product_weld_01.jpg`
  - `labels/train/product_weld_01.txt`
- 라벨은 YOLO segmentation 형식입니다.

```
0 x1 y1 x2 y2 x3 y3 ...
```

좌표는 이미지 width/height로 나눈 **0~1 정규화** 값입니다.  
Frontend Dataset Builder에서 export한 TXT/ZIP을 그대로 사용할 수 있습니다.

### train / val 분리

1. 전체 샘플을 준비한 뒤, 대략 **80% train / 20% val**로 나눕니다.
2. train 이미지는 `images/train`, 라벨은 `labels/train`
3. val 이미지는 `images/val`, 라벨은 `labels/val`
4. 같은 샘플의 이미지·라벨 쌍을 train과 val에 **중복하지 마세요**.

### 권장 데이터 수

| 목적 | 권장 |
|------|------|
| 동작 테스트 | 이미지 **10장 이상** (train+val) |
| 포트폴리오/데모 | **30~50장 이상** |
| 더 안정적인 성능 | 클래스 다양성과 배경 조건을 늘린 수십~수백 장 |

소량 데이터로도 학습은 돌아가지만, 과적합·일반화 부족이 나기 쉽습니다.

## Frontend ZIP → datasets/weld-seg import

1. Frontend에서 AI 라벨링 후 **YOLO 샘플 ZIP**을 다운로드합니다.
2. ZIP을 train 또는 val로 넣습니다.

```bash
python backend/yolo/import_sample.py --zip downloads/weld_001.zip --split train
python backend/yolo/import_sample.py --zip downloads/weld_010.zip --split val --overwrite
```

옵션:

| 인자 | 기본값 | 설명 |
|------|--------|------|
| `--zip` | (필수) | Dataset Builder에서 받은 ZIP 경로 |
| `--split` | `train` | `train` 또는 `val` |
| `--dataset` | `datasets/weld-seg` | 데이터셋 루트 |
| `--overwrite` | off | 같은 파일명이 있으면 덮어쓰기 |

3. 데이터셋 검증:

```bash
python backend/yolo/validate_dataset.py
```

4. 학습 (샘플이 충분히 모인 뒤):

```bash
python backend/yolo/train_yolo_seg.py --epochs 30 --imgsz 640 --batch 4
```

## 학습 전 데이터셋 검증 (필수)

학습하기 **전에** 반드시 데이터셋 구성을 검사하세요.

```bash
python backend/yolo/validate_dataset.py
python backend/yolo/validate_dataset.py --dataset datasets/weld-seg
```

검사 내용:
- train/val 이미지·라벨 개수
- 파일명 매칭 (missing label / orphan label)
- 빈 라벨, class_id=0, 좌표 0~1, polygon 점 ≥3, 좌표 개수 짝수
- 지원 이미지: `.jpg` `.jpeg` `.png` `.webp`

통과 시 `Dataset is ready for YOLO segmentation training.` 이 출력됩니다.  
`train_yolo_seg.py`도 학습 시작 전 같은 검증을 **자동 실행**합니다 (실패 시 학습 중단).  
비권장: `--skip-validate`

## 설치

프로젝트 루트 또는 `backend`에서 가상환경을 활성화한 뒤:

```bash
cd backend
pip install -r requirements.txt
```

`ultralytics`가 추가되어 있으며, `torch`는 ultralytics 의존성으로 함께 설치됩니다.  
(이 저장소에서는 torch 버전을 별도로 고정하지 않습니다.)

최초 학습 시 `yolo11n-seg.pt` 가중치가 없으면 Ultralytics가 자동 다운로드할 수 있습니다.

## 학습

프로젝트 **루트**에서 실행하는 것을 권장합니다.

```bash
python backend/yolo/train_yolo_seg.py --epochs 30 --imgsz 640 --batch 4
```

주요 옵션:

| 인자 | 기본값 | 설명 |
|------|--------|------|
| `--data` | `datasets/weld-seg/data.yaml` | 데이터셋 yaml |
| `--model` | `yolo11n-seg.pt` | 시작 세그멘테이션 모델 |
| `--epochs` | `30` | 에폭 |
| `--imgsz` | `640` | 입력 크기 |
| `--batch` | `4` | 배치 |
| `--device` | `cpu` | `cpu`, `0`, `mps`, `auto` |

학습 결과는 보통 다음 위치에 저장됩니다.

```
runs/segment/train/
└── weights/
    ├── best.pt
    └── last.pt
```

스크립트가 끝나면 `best.pt` 경로를 터미널에 출력합니다.

### CPU 주의

CPU만으로 학습하면 **매우 느릴 수** 있습니다.  
학부 실습·데모에서는 epochs를 줄이거나, GPU/Colab 환경을 고려하세요.

## 예측

```bash
python backend/yolo/predict_yolo_seg.py ^
  --model runs/segment/train/weights/best.pt ^
  --image sample.jpg
```

macOS / Linux:

```bash
python backend/yolo/predict_yolo_seg.py \
  --model runs/segment/train/weights/best.pt \
  --image sample.jpg
```

| 인자 | 필수 | 기본값 | 설명 |
|------|------|--------|------|
| `--image` | ✅ | — | 입력 이미지 |
| `--model` | | `runs/segment/train/weights/best.pt` | 학습된 가중치 |
| `--conf` | | `0.25` | confidence |
| `--save` / `--no-save` | | save on | 결과 이미지 저장 |

예측 결과는 `runs/segment/predict/` 아래에 저장됩니다.

## 현재 단계 / 다음 단계

- ✅ Dataset Builder (프론트)로 라벨·ZIP·`data.yaml` export
- ✅ 이 폴더의 **학습·예측 스크립트**
- ❌ FastAPI에 YOLO 추론 API 연결 — **다음 단계**
- ❌ SAM 연동 — 아직 하지 않음

워크플로 요약:

1. Frontend에서 라벨링 → ZIP/TXT export  
2. `datasets/weld-seg/images|labels/{train,val}` 에 배치  
3. `train_yolo_seg.py` 로 학습  
4. `predict_yolo_seg.py` 로 단일 이미지 확인  
5. (이후) FastAPI 추론 엔드포인트 연동
