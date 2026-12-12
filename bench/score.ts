// 측정 채점 — truth.csv 를 읽고, OCR 텍스트에 정답 합계·날짜·가게명이 들어 있는지 본다.
// 파서가 아니라 'OCR 이 읽어내기는 했는가' 를 재는 자리다 (단계 0). 화면 코드와 떼어 테스트한다

export interface Truth {
  id: string
  total: number
  currency: string
  date: string
  time: string
  merchant: string
  payment: string
}

export interface Hits {
  totalHit: boolean
  dateHit: boolean
  merchantHit: boolean
}

/** 쉼표 구분 CSV. 따옴표로 감싼 필드 안의 쉼표만 지킨다 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.startsWith('#')) continue
    const cells: string[] = []
    let cell = ''
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cell += '"'
          i++
        } else if (ch === '"') quoted = false
        else cell += ch
      } else if (ch === '"') quoted = true
      else if (ch === ',') {
        cells.push(cell.trim())
        cell = ''
      } else cell += ch
    }
    cells.push(cell.trim())
    rows.push(cells)
  }
  return rows
}

export function readTruth(raw: string | undefined): Map<string, Truth> {
  const out = new Map<string, Truth>()
  if (raw === undefined) return out
  const rows = parseCsv(raw)
  const header = rows.shift()
  if (header === undefined) return out
  const at = (cells: string[], name: string): string => {
    const i = header.indexOf(name)
    return i < 0 ? '' : (cells[i] ?? '')
  }
  for (const cells of rows) {
    const id = at(cells, 'id')
    if (id === '') continue
    out.set(id, {
      id,
      total: Number(at(cells, 'total').replace(/[^\d-]/g, '')),
      currency: at(cells, 'currency'),
      date: at(cells, 'date'),
      time: at(cells, 'time'),
      merchant: at(cells, 'merchant'),
      payment: at(cells, 'payment'),
    })
  }
  return out
}

/**
 * 숫자 토큰을 뽑아 구분 기호를 떼고 모은다.
 * 금액을 이렇게 비교하는 이유는 OCR 이 `8,420` 을 `8, 420` `8.420` 으로도 읽기 때문이다.
 * 앞의 0 은 떼어 `0842` 와 `842` 를 같게 본다.
 */
export function numberTokens(text: string): Set<string> {
  const out = new Set<string>()
  for (const match of text.matchAll(/\d[\d.,\s]*\d|\d/g)) {
    const digits = match[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '')
    if (digits !== '') out.add(digits)
  }
  return out
}

/**
 * 날짜가 어떤 표기로든 들어 있는지 본다. `YYYYMMDD` 와 `YYMMDD` 둘만 찾는다 —
 * `MMDD` 는 네 자리라 전화번호·상품코드에 우연히 맞는 일이 잦아 뺐다.
 */
export function dateCandidates(date: string): string[] {
  const digits = date.replace(/\D/g, '')
  if (digits.length !== 8) return []
  return [digits, digits.slice(2)]
}

const squash = (s: string): string => s.replace(/\s+/g, '').toLowerCase()

/**
 * 날짜처럼 생긴 토큰마다 숫자만 모은다. 숫자 묶음은 날짜 구분 기호(`- . / 年 月 日`)로만
 * 이어 붙이고, 기호 앞뒤 공백은 OCR 이 끼워 넣는 일이 잦아 봐준다. 줄바꿈이나 공백만으로는
 * 잇지 않는다 — 무관한 두 숫자 사이에 6자리 `YYMMDD` 가 우연히 걸치지 않게 한다.
 * `2026-12-18` → `20261218`, `2026 年 12 月 18 日` → `20261218`, `2026-12-18 14:32` → `20261218`·`14`·`32`
 */
export function dateTokens(text: string): string[] {
  const out: string[] = []
  for (const line of text.split(/\r?\n/)) {
    for (const match of line.matchAll(/\d+(?:[ \t]*[-./年月日][ \t]*\d+)*/g)) {
      out.push(match[0].replace(/\D/g, ''))
    }
  }
  return out
}

export function score(truth: Truth | undefined, text: string): Hits {
  if (truth === undefined) return { totalHit: false, dateHit: false, merchantHit: false }
  const tokens = numberTokens(text)
  const dates = new Set(dateTokens(text))
  return {
    totalHit: tokens.has(String(truth.total)),
    // 토큰 전체가 날짜와 같아야 적중이다. 포함으로 보면 `03-2612-1890` 같은 전화번호에 걸린다
    dateHit: dateCandidates(truth.date).some((d) => dates.has(d)),
    merchantHit: truth.merchant !== '' && squash(text).includes(squash(truth.merchant)),
  }
}
