import type { MeasurementMode } from '../types/measurement'

interface ModeSelectorProps {
  mode: MeasurementMode
  onChange: (mode: MeasurementMode) => void
  disabled?: boolean
  referenceCount: number
  weldPointCount: number
  hasRoi: boolean
  labelingPointCount: number
  labelCount: number
}

const MODES: {
  id: MeasurementMode
  label: string
  description: string
}[] = [
  {
    id: 'reference',
    label: '1. 기준 구간 선택',
    description: '기준 길이에 해당하는 양 끝점 A, B를 지정합니다. (최대 2점)',
  },
  {
    id: 'weld',
    label: '2. 용접 경로 측정',
    description: '용접부를 따라 점을 찍어 polyline 길이를 계산합니다.',
  },
  {
    id: 'roi',
    label: '3. ROI 영역 선택',
    description: '용접부 주변을 드래그/두 점으로 사각형 ROI로 지정합니다.',
  },
  {
    id: 'labeling',
    label: '4. AI 라벨링',
    description:
      '용접부 polygon을 그려 YOLO segmentation 학습 라벨을 만듭니다.',
  },
]

export function ModeSelector({
  mode,
  onChange,
  disabled = false,
  referenceCount,
  weldPointCount,
  hasRoi,
  labelingPointCount,
  labelCount,
}: ModeSelectorProps) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        측정 모드
      </p>
      <div className="grid gap-2">
        {MODES.map((item) => {
          const active = mode === item.id
          const meta =
            item.id === 'reference'
              ? `${referenceCount}/2 점`
              : item.id === 'weld'
                ? `${weldPointCount}점`
                : item.id === 'roi'
                  ? hasRoi
                    ? '지정됨'
                    : '미지정'
                  : `초안 ${labelingPointCount} · 저장 ${labelCount}`

          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(item.id)}
              className={[
                'rounded-md border px-3 py-3 text-left transition-colors',
                active
                  ? item.id === 'labeling'
                    ? 'border-teal-600 bg-teal-50 text-slate-900'
                    : 'border-blue-600 bg-blue-50 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
              ].join(' ')}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="block text-sm font-semibold">{item.label}</span>
                <span className="text-[11px] font-medium text-slate-500">
                  {meta}
                </span>
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                {item.description}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
