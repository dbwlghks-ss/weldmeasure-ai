# Vercel 배포 가이드 (Frontend only)

이 문서는 **frontend만** Vercel에 배포할 때 필요한 설정과 제한 사항을 정리합니다.  
FastAPI `backend/`는 Vercel에 올리지 않습니다.

## 사전 확인

로컬에서 frontend 빌드가 통과하는지 확인합니다.

```bash
cd frontend
npm install
npm run build
```

빌드 결과물은 `frontend/dist/`에 생성됩니다.

## Vercel 프로젝트 설정

GitHub 리포지토리를 연결한 뒤 Vercel에서 **Add New Project** → 해당 repo를 Import합니다.

| 설정 | 값 |
|---|---|
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |

> Root Directory를 `frontend`로 지정해야 `package.json`과 Vite 설정을 올바르게 인식합니다.

### 권장 배포 순서

1. GitHub에 리포지토리를 만들고 코드를 push
2. [Vercel](https://vercel.com)에서 **Add New Project** → GitHub repo Import
3. Root Directory를 `frontend`로 설정
4. Framework Preset이 **Vite**인지 확인
5. Deploy

## 환경 변수

로컬 개발용 예시는 `frontend/.env.example`에 있습니다.

```env
VITE_API_BASE_URL=http://localhost:8000
```

Vercel 대시보드 → **Project Settings → Environment Variables**에서 설정합니다.

| 변수 | 설명 |
|---|---|
| `VITE_API_BASE_URL` | FastAPI 백엔드 URL. 백엔드를 아직 배포하지 않았다면 설정하지 않아도 됩니다 (기본값 `http://localhost:8000`은 Vercel 배포본에서 동작하지 않음). |

나중에 FastAPI를 Railway, Render, Fly.io, VPS 등에 배포한 뒤, Vercel에 배포된 API 주소로 설정하면 백엔드 연동 기능이 활성화됩니다.

예:

```env
VITE_API_BASE_URL=https://your-api.example.com
```

변경 후 **Redeploy**가 필요합니다.

## 백엔드 미연결 시 동작

Vercel 배포본만으로는 FastAPI 백엔드가 연결되지 않습니다. 아래 기능은 **사용할 수 없습니다**.

- Backend OpenCV 품질 분석 (`POST /analyze-image`)
- ROI OpenCV 분석 (`POST /analyze-weld-roi`)
- YOLO 추론 API (현재 FastAPI에도 미연동 — CLI 전용)

### 백엔드 없이 사용 가능한 기능

프론트엔드만으로도 다음은 정상 동작합니다.

- 이미지 업로드
- CAD 기준 치수 기반 수동 측정
- W 결과 저장
- CSV/TXT 리포트
- AI 라벨링 (polygon 그리기)
- YOLO TXT / JSON / ZIP export

## GitHub push 전 점검

루트 `.gitignore`에 아래가 포함되어 있는지 확인합니다.

| 항목 | 이유 |
|---|---|
| `backend/.venv` | Python 가상환경 |
| `node_modules` | npm 의존성 |
| `frontend/dist` | Vercel이 빌드하므로 불필요 |
| `runs/` | YOLO 학습 결과·가중치 |
| `*.pt` | YOLO 모델 가중치 |
| `downloads/` | 샘플 ZIP 등 대용량 다운로드 |
| `__pycache__` | Python 캐시 |
| `.DS_Store` | macOS 메타데이터 |

이미 git에 올라간 대용량 파일이 있다면 index에서만 제거합니다 (로컬 파일은 유지).

```bash
git rm -r --cached runs/ downloads/ yolo11n-seg.pt 2>/dev/null || true
git rm --cached downloads/*.zip 2>/dev/null || true
```

### datasets/ 폴더

현재 `datasets/weld-seg/`는 데모용 소량 데이터로 repo에 포함해도 됩니다.  
데이터셋이 커지면 `.gitignore`에 `datasets/`를 추가하거나 Git LFS를 검토하세요.

## 권장 커밋 메시지

```
Prepare frontend deployment for Vercel
```
