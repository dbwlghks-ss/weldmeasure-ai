# WeldMeasure AI

CAD 기준 치수 기반 용접 길이 측정 보조 툴.

## 구조

```
weldmeasure-ai/
├── frontend/   # Vite + React + TypeScript (Manual Measurement MVP)
└── backend/    # FastAPI skeleton (AI 분석 준비용, 모델 미연동)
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

## Backend 실행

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
- Analyze stub: `POST http://localhost:8000/analyze-image` (multipart form field `file`)
- Swagger UI: `http://localhost:8000/docs`

프론트엔드(Vite) 로컬 주소(`http://localhost:5173`)에 대해 CORS가 열려 있습니다.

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
- 환경 변수는 현재 MVP 단계에서는 필수가 아닙니다.

### GitHub → Vercel 권장 순서

1. GitHub에 리포지토리를 만들고 코드를 push
2. [Vercel](https://vercel.com)에서 **Add New Project** → 해당 GitHub repo Import
3. Root Directory를 `frontend`로 설정
4. Framework Preset이 Vite인지 확인 후 Deploy

## 현재 단계

- Frontend: 수동 측정 MVP (이미지 업로드, 기준 A–B, 다중 용접 저장, 신뢰도, 리포트/CSV)
- Backend: FastAPI 뼈대만 구성 (`/health`, `/analyze-image` stub)
- YOLO / SAM / 실제 AI 분석은 아직 연결하지 않음
