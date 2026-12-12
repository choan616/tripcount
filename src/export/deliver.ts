// CSV 파일을 기기에 넘긴다 — 터치 기기는 공유 시트(아이폰 '파일에 저장'), 그 밖에는 a[download] 내려받기 (F-16)
import { CSV_BOM } from './csv.ts'

export type CsvDelivery = 'shared' | 'downloaded' | 'cancelled'

/**
 * 아이폰 홈 화면 앱은 a[download] 로 blob 을 열면 앱 안에서 파일 화면으로 넘어가 돌아올 길이 없을 수 있어
 * 공유 시트를 먼저 쓴다. 사파리는 사용자 누르기 직후에만 공유를 허락하므로, 부르기 전에 await 하지 않는다
 */
export async function deliverCsv(fileName: string, csv: string): Promise<CsvDelivery> {
  const file = new File([CSV_BOM + csv], fileName, { type: 'text/csv' })
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] }) === true) {
    try {
      // 제목·글을 같이 넘기면 iOS 가 글을 따로 된 항목으로 붙이는 경우가 있어 파일만 넘긴다
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // 그 밖의 실패(NotAllowedError 등)는 내려받기로 넘어간다
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  // 곧바로 풀면 브라우저에 따라 내려받기가 끊긴다
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'downloaded'
}
