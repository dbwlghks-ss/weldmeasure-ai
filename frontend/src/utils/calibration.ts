import type { CalibrationUiStatus, ReferenceSegment } from '../types/measurement'

export function hasReferencePoints(segment: ReferenceSegment): boolean {
  return Boolean(segment.start && segment.end)
}

export function getCalibrationUiStatus(input: {
  segment: ReferenceSegment
  draftReferenceLengthMm: number
  confirmedReferenceLengthMm: number
}): CalibrationUiStatus {
  const { segment, draftReferenceLengthMm, confirmedReferenceLengthMm } = input

  if (!segment.start || !segment.end) {
    return 'needs_points'
  }
  if (!(draftReferenceLengthMm > 0) && !(confirmedReferenceLengthMm > 0)) {
    return 'needs_length_input'
  }
  if (!(confirmedReferenceLengthMm > 0)) {
    return 'needs_confirm'
  }
  if (
    draftReferenceLengthMm > 0 &&
    draftReferenceLengthMm !== confirmedReferenceLengthMm
  ) {
    return 'pending_reapply'
  }
  return 'complete'
}

export function calibrationUiStatusLabel(status: CalibrationUiStatus): string {
  switch (status) {
    case 'needs_points':
      return '기준점 선택 필요'
    case 'needs_length_input':
      return '기준 길이 입력 필요'
    case 'needs_confirm':
      return '기준 길이 설정 확인 필요'
    case 'pending_reapply':
      return '기준 길이 변경사항 미적용'
    case 'complete':
      return '캘리브레이션 완료'
  }
}

/** True when confirmed length can produce mm measurements. */
export function isCalibrationConfirmed(
  status: CalibrationUiStatus,
): boolean {
  return status === 'complete' || status === 'pending_reapply'
}
