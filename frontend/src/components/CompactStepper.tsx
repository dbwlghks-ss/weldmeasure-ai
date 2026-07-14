interface CompactStepperProps {
  steps: { id: string; label: string; done: boolean; active?: boolean }[]
}

export function CompactStepper({ steps }: CompactStepperProps) {
  return (
    <nav
      aria-label="측정 진행 단계"
      className="flex flex-wrap items-stretch gap-2"
    >
      {steps.map((step, index) => (
        <div
          key={step.id}
          className={[
            'flex min-w-[8.5rem] flex-1 items-center gap-2.5 rounded-2xl border px-3 py-2.5 transition-colors',
            step.done
              ? 'border-emerald-200 bg-emerald-50/80'
              : step.active
                ? 'border-indigo-300 bg-indigo-50 shadow-sm'
                : 'border-[#E5E7EB] bg-white',
          ].join(' ')}
        >
          <span
            className={[
              'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
              step.done
                ? 'bg-emerald-600 text-white'
                : step.active
                  ? 'bg-indigo-700 text-white'
                  : 'bg-slate-100 text-slate-500',
            ].join(' ')}
          >
            {step.done ? '✓' : index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
              Step {index + 1}
            </p>
            <p
              className={[
                'truncate text-sm font-semibold',
                step.done
                  ? 'text-emerald-900'
                  : step.active
                    ? 'text-indigo-950'
                    : 'text-slate-600',
              ].join(' ')}
            >
              {step.label}
            </p>
          </div>
        </div>
      ))}
    </nav>
  )
}
