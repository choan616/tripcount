// 'HH:MM' 시각 셈 — 분으로 바꾸기, 더하기(그날 23:59 에서 멈춤), 시간 휠의 기본값과 분 목록 (D-96·97)

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

/** 'HH:MM' 을 0시부터의 분으로. 형식이 틀리면 null */
export function toMinutes(clock: string): number | null {
  const m = CLOCK.exec(clock)
  return m === null ? null : Number(m[1]) * 60 + Number(m[2])
}

/** 분을 'HH:MM' 으로. 0~23:59 밖은 그 끝에서 멈춘다 — 자정을 넘기는 일정은 받지 않는다(validateScheduleForm) */
export function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)))
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`
}

/** 시간 휠의 분 칸 — 5분 간격. 지금 값이 5분 단위가 아니면(가져온 일정 등) 그 분도 끼워 그대로 고를 수 있게 한다 */
export function minuteOptions(current: number | null): number[] {
  const list = Array.from({ length: 12 }, (_, i) => i * 5)
  if (current !== null && current % 5 !== 0) {
    list.push(current)
    list.sort((a, b) => a - b)
  }
  return list
}

/** 빈 칸을 열 때 휠이 서는 시각. 시작은 09:00, 끝은 시작 1시간 뒤(시작이 없으면 10:00) */
export function defaultClock(key: 'startTime' | 'endTime', startTime: string): string {
  if (key === 'startTime') return '09:00'
  const start = toMinutes(startTime)
  return start === null ? '10:00' : fromMinutes(start + 60)
}
