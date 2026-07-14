# WeldMeasure AI

CAD 기준 치수 기반 용접 길이 측정 보조 툴.  
수동 측정 + OpenCV ROI + (선택) YOLO segmentation 학습 데이터 준비까지 포함합니다.

## 구조

```
weldmeasure-ai/
├── frontend/          # Vite + React + TypeScript
├── backend/           # FastAPI (품질/ROI OpenCV) + yolo/ CLI 스크립트
└── datasets/
    └── weld-seg/      # YOLO segmentation 데이터셋 (images/labels/data.yaml)
```

## Frontend 실행

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 `http://localhost:5173` 을 엽니다.

```bash
cd frontend
npm run build
```

주요 프론트 기능: 이미지 업로드, CAD/실측 기준 측정, ROI OpenCV 분석, Manual/ROI 검증, AI 라벨링, YOLO 라벨·ZIP·`data.yaml` export.

## Backend 실행 (API)

Python 3.10+ 권장.

```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

- Health: `http://localhost:8000/health`
- OpenCV 품질: `POST /analyze-image`
- OpenCV ROI: `POST /analyze-weld-roi`
- Swagger UI: `http://localhost:8000/docs`

프론트엔드(Vite) 로컬 주소(`http://localhost:5173`)에 대해 CORS가 열려 있습니다.  
**YOLO 추론은 FastAPI에 아직 연결되어 있지 않습니다.**

## YOLO 학습 준비 흐름

아직 서버 자동 추론이 아니라, **라벨링 → ZIP import → 검증 → CLI 학습 → 예측** 단계입니다.

1. **데이터셋 준비 (Frontend)**  
   AI 라벨링 모드로 polygon을 그리고 Dataset Builder에서 YOLO 샘플 ZIP / TXT / `data.yaml`을 export합니다.
2. **ZIP import (권장)**  
   ```bash
   python backend/yolo/import_sample.py --zip downloads/weld_001.zip --split train
   python backend/yolo/import_sample.py --zip downloads/weld_010.zip --split val
   ```
   이미지 → `images/{split}/`, 라벨 → `labels/{split}/`, JSON → `metadata/{split}/`  
   (수동 배치도 가능: 이미지·라벨 **파일명(확장자 제외)이 동일**해야 합니다.)
3. **데이터셋 검증 (필수)**  
   ```bash
   python backend/yolo/validate_dataset.py
   ```
   이미지·라벨 매칭, YOLO seg 좌표 형식, class_id=0 등을 검사합니다.  
   (`train_yolo_seg.py`도 학습 전 자동 검증합니다.)
4. **학습 (CLI)**  
   ```bash
   pip install -r backend/requirements.txt
   python backend/yolo/train_yolo_seg.py --epochs 30 --imgsz 640 --batch 4
   ```
5. **예측 (CLI)**  
   ```bash
   python backend/yolo/predict_yolo_seg.py --model runs/segment/train/weights/best.pt --image sample.jpg
   ```

자세한 설명: [`backend/yolo/README.md`](backend/yolo/README.md), [`datasets/weld-seg/README.md`](datasets/weld-seg/README.md)

권장: 테스트용 **10장 이상**, 포트폴리오용 **30~50장 이상**. CPU 학습은 느릴 수 있습니다.

설치 안내: `ultralytics`는 `backend/requirements.txt`에 포함되어 있으며, `torch`는 ultralytics 의존성으로 설치됩니다. 이 단계에서는 학습을 자동 실행하지 않습니다.

## Vercel 배포 (Frontend)

GitHub 리포지토리를 연결한 뒤 Vercel에서 프로젝트를 Import합니다.

| 설정 | 값 |
|---|---|
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |

참고:
- 배포 대상은 Frontend만 해당합니다. FastAPI `backend`는 Vercel에 올리지 않습니다.
- Root Directory를 `frontend`로 지정해야 `package.json`과 Vite 설정을 올바르게 인식합니다.

### GitHub → Vercel 권장 순서

1. GitHub에 리포지토리를 만들고 코드를 push
2. [Vercel](https://vercel.com)에서 **Add New Project** → 해당 GitHub repo Import
3. Root Directory를 `frontend`로 설정
4. Framework Preset이 Vite인지 확인 후 Deploy

## 현재 단계

- Frontend: 수동 측정, ROI OpenCV, 검증, Dataset Builder (YOLO 라벨 export)
- Backend API: `/health`, `/analyze-image`, `/analyze-weld-roi` (OpenCV)
- YOLO: **학습/예측 CLI만** (`backend/yolo/`) — FastAPI 추론·SAM 미연동
