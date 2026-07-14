import type { ChangeEvent } from 'react'

interface ImageUploaderProps {
  fileName: string | null
  onUpload: (file: File) => void
  onClear: () => void
}

export function ImageUploader({ fileName, onUpload, onClear }: ImageUploaderProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onUpload(file)
    event.target.value = ''
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="saas-btn-primary inline-flex cursor-pointer items-center gap-2">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="h-4 w-4 fill-current"
        >
          <path d="M10.75 3.5a.75.75 0 0 0-1.5 0v5.19l-1.72-1.72a.75.75 0 1 0-1.06 1.06l3 3a.75.75 0 0 0 1.06 0l3-3a.75.75 0 1 0-1.06-1.06l-1.72 1.72V3.5Z" />
          <path d="M3.5 12.75a.75.75 0 0 0-1.5 0V15A2.25 2.25 0 0 0 4.25 17.25h11.5A2.25 2.25 0 0 0 18 15v-2.25a.75.75 0 0 0-1.5 0V15a.75.75 0 0 1-.75.75H4.25a.75.75 0 0 1-.75-.75v-2.25Z" />
        </svg>
        이미지 업로드
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={handleChange}
        />
      </label>
      <button
        type="button"
        onClick={onClear}
        disabled={!fileName}
        className="saas-btn-secondary disabled:opacity-40"
      >
        초기화
      </button>
      {!fileName && (
        <span className="text-sm text-slate-400">
          JPG, PNG 등 제품 사진을 선택하세요
        </span>
      )}
    </div>
  )
}
