# WeldMeasure AI

CAD 기준 치수 기반 용접 길이 측정 보조 툴 (Frontend MVP).

## 구조

```
weldmeasure-ai/
└── frontend/          # Vite + React + TypeScript
```

## 실행 방법

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 `http://localhost:5173` 을 엽니다.

## 빌드

```bash
cd frontend
npm run build
```

## 현재 단계

Manual Measurement MVP — 이미지 업로드, 기준 구간/용접 경로 선택 UI, 결과 패널.
AI 모델, 백엔드, Supabase는 아직 연동하지 않습니다.
