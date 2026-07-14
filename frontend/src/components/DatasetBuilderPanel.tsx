import { useState } from 'react'
import type { DatasetLabel, PolygonPoint } from '../types/dataset'
import { sanitizeSampleName } from '../utils/datasetExport'

interface DatasetBuilderPanelProps {
  hasImage: boolean
  labels: DatasetLabel[]
  draftPoints: PolygonPoint[]
  sampleName: string
  onSampleNameChange: (name: string) => void
  onFinalizeDraft: () => void
  onClearDraft: () => void
  onDeleteLabel: (id: string) => void
  onClearAllLabels: () => void
  onExportYoloTxt: () => void
  onExportLegacyYoloTxt: () => void
  onExportJson: () => void
  onExportDataYaml: () => void
  onExportSampleZip: () => void
  onExportFlatPackage: () => void
  isExportingZip?: boolean
}

export function DatasetBuilderPanel({
  hasImage,
  labels,
  draftPoints,
  sampleName,
  onSampleNameChange,
  onFinalizeDraft,
  onClearDraft,
  onDeleteLabel,
  onClearAllLabels,
  onExportYoloTxt,
  onExportLegacyYoloTxt,
  onExportJson,
  onExportDataYaml,
  onExportSampleZip,
  onExportFlatPackage,
  isExportingZip = false,
}: DatasetBuilderPanelProps) {
  const [open, setOpen] = useState(true)
  const canFinalize = draftPoints.length >= 3
  const canExport = labels.length > 0
  const safeName = sanitizeSampleName(sampleName)

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-left"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            AI 학습 데이터 준비 {open ? '▾' : '▸'}
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            Dataset Builder · YOLO Segmentation 라벨
          </p>
        </button>
      </div>

      {!open ? (
        <p className="text-xs text-slate-500">
          저장된 라벨 {labels.length}개 · sample {safeName}
        </p>
      ) : (
        <>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3 text-xs leading-relaxed text-slate-700">
            <p className="font-semibold text-slate-900">Dataset 준비 가이드</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>용접부 사진을 업로드합니다.</li>
              <li>AI 라벨링 모드에서 용접부 polygon을 지정합니다.</li>
              <li>YOLO 라벨을 다운로드합니다.</li>
              <li>
                이미지는{' '}
                <code className="rounded bg-white px-1">datasets/weld-seg/images/train</code>{' '}
                또는{' '}
                <code className="rounded bg-white px-1">val</code>에 넣습니다.
              </li>
              <li>
                라벨 txt는{' '}
                <code className="rounded bg-white px-1">datasets/weld-seg/labels/train</code>{' '}
                또는{' '}
                <code className="rounded bg-white px-1">val</code>에 넣습니다.
              </li>
              <li>
                <code className="rounded bg-white px-1">data.yaml</code>을 사용해
                YOLO segmentation 학습을 진행할 수 있습니다.
              </li>
            </ol>
          </div>

          {!hasImage ? (
            <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              이미지를 업로드한 뒤 AI 라벨링 모드에서 polygon을 지정하세요.
            </p>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs">
                <span className="font-semibold text-slate-700">Sample name</span>
                <input
                  type="text"
                  value={sampleName}
                  onChange={(e) => onSampleNameChange(e.target.value)}
                  placeholder="product_weld_01"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  export 파일: {safeName}.txt / {safeName}.json / {safeName}.zip
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
                <span className="font-semibold">초안 polygon</span>
                <span>{draftPoints.length}점</span>
                <span className="text-teal-700/80">
                  · 최소 3점 · 더블클릭 또는 완료
                </span>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    disabled={!canFinalize}
                    onClick={onFinalizeDraft}
                    className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                  >
                    polygon 완료 (L{labels.length + 1})
                  </button>
                  <button
                    type="button"
                    disabled={draftPoints.length === 0}
                    onClick={onClearDraft}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    초안 취소
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={onExportYoloTxt}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  YOLO 라벨 TXT ({safeName}.txt)
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={onExportJson}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  라벨 JSON ({safeName}.json)
                </button>
                <button
                  type="button"
                  disabled={!canExport || isExportingZip}
                  onClick={onExportSampleZip}
                  className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                >
                  {isExportingZip ? 'ZIP 생성 중…' : 'YOLO 샘플 ZIP'}
                </button>
                <button
                  type="button"
                  disabled={!canExport || isExportingZip}
                  onClick={onExportFlatPackage}
                  className="rounded-md border border-teal-600 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  단일 샘플 패키지
                </button>
                <button
                  type="button"
                  onClick={onExportDataYaml}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800"
                >
                  data.yaml
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={onExportLegacyYoloTxt}
                  className="rounded-md border border-dashed border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 hover:border-slate-500 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  yolo-labels.txt (레거시)
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  라벨 {labels.length}개
                </p>
                <button
                  type="button"
                  disabled={labels.length === 0}
                  onClick={onClearAllLabels}
                  className="rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  전체 라벨 초기화
                </button>
              </div>

              {labels.length === 0 ? (
                <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  아직 저장된 라벨이 없습니다. 캔버스에서 점을 찍고 polygon을
                  완료하세요.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2 font-semibold">표시</th>
                        <th className="px-2.5 py-2 font-semibold">ID</th>
                        <th className="px-2.5 py-2 font-semibold">label</th>
                        <th className="px-2.5 py-2 font-semibold">점 개수</th>
                        <th className="px-2.5 py-2 font-semibold">이미지</th>
                        <th className="px-2.5 py-2 font-semibold">삭제</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labels.map((item, index) => (
                        <tr
                          key={item.id}
                          className="border-t border-slate-200 bg-white text-slate-800"
                        >
                          <td className="px-2.5 py-2 font-semibold text-teal-800">
                            L{index + 1}
                          </td>
                          <td
                            className="max-w-[7rem] truncate px-2.5 py-2 font-mono text-[10px] text-slate-500"
                            title={item.id}
                          >
                            {item.id.slice(0, 8)}…
                          </td>
                          <td className="px-2.5 py-2">
                            <span className="rounded bg-teal-50 px-1.5 py-0.5 font-medium text-teal-800">
                              {item.label}
                            </span>
                          </td>
                          <td className="px-2.5 py-2">{item.points.length}</td>
                          <td className="px-2.5 py-2 text-slate-600">
                            {item.imageWidth}×{item.imageHeight}
                          </td>
                          <td className="px-2.5 py-2">
                            <button
                              type="button"
                              onClick={() => onDeleteLabel(item.id)}
                              className="rounded border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                            >
                              삭제
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
