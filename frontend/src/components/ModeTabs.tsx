import type { MeasurementMode } from '../types/measurement'

interface ModeTabsProps {
  mode: MeasurementMode
  onChange: (mode: MeasurementMode) => void
  disabled?: boolean
}

const TABS: {
  id: MeasurementMode
  label: string
  description: string
  advanced?: boolean
}[] = [
  {
    id: 'reference',
    label: '기준 설정',
    description: 'CAD 치수를 알고 있는 기준 구간을 선택합니다.',
  },
  {
    id: 'weld',
    label: '수동 측정',
    description: '용접 경로를 직접 클릭해 길이를 측정합니다.',
  },
  {
    id: 'roi',
    label: 'ROI 분석',
    description: '용접부 주변만 좁게 선택해 OpenCV로 후보 길이를 추정합니다.',
  },
  {
    id: 'labeling',
    label: 'AI 라벨링',
    description: 'YOLO 학습용 polygon 라벨을 생성합니다.',
    advanced: true,
  },
]

export function ModeTabs({ mode, onChange, disabled = false }: ModeTabsProps) {
  const active = TABS.find((t) => t.id === mode) ?? TABS[0]

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label="작업 모드"
        className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100/90 p-1.5"
      >
        {TABS.map((tab) => {
          const selected = mode === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              disabled={disabled}
              onClick={() => onChange(tab.id)}
              className={[
                'rounded-xl px-2.5 py-2 text-sm font-semibold transition-all',
                selected
                  ? tab.advanced
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-indigo-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
              ].join(' ')}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <p className="text-sm leading-relaxed text-slate-500">{active.description}</p>
    </div>
  )
}
