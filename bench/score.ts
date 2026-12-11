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
/** 날짜 비교용. 구분 기호를 모두 떼고 숫자만 남긴다 — `2026-10-02` 는 숫자 토큰으로 쪼개져 안 맞는다 */
const digitsOnly = (s: string): string => s.replace(/\D/g, '')

export function score(truth: Truth | undefined, text: string): Hits {
  if (truth === undefined) return { totalHit: false, dateHit: false, merchantHit: false }
  const tokens = numberTokens(text)
  const digits = digitsOnly(text)
  return {
    totalHit: tokens.has(String(truth.total)),
    dateHit: dateCandidates(truth.date).some((d) => digits.includes(d)),
    merchantHit: truth.merchant !== '' && squash(text).includes(squash(truth.merchant)),
  }
}
