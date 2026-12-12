// 로캘 팩 타입과 고르기 — 여행 국가로 팩을 찾고, 팩이 없는 나라는 팩 전부의 키워드를 합친 공통 팩을 쓴다 (F-25)
import en from './en.json'
import jp from './jp.json'
import kr from './kr.json'

/** schema.json 과 같은 모양. 검증은 npm run validate:data 가 한다 */
export interface LocalePack {
  id: string
  name: string
  countries: string[]
  ocrLangs: string[]
  number: { groupSeparator: string; decimalSeparator: string }
  currencies: { code: string; symbols: string[] }[]
  totalKeywords: string[]
  subtotalKeywords?: string[]
  taxKeywords?: string[]
  excludeKeywords: string[]
  tenderKeywords?: string[]
  changeKeywords?: string[]
  tax: { mode: 'included' | 'excluded' | 'mixed' }
  tip: { present: boolean; keywords?: string[] }
  dateFormats: string[]
  eras?: { name: string; startYear: number }[]
  paymentKeywords: { cash: string[]; card: string[] }
}

export const PACKS: readonly LocalePack[] = [kr, jp, en] as LocalePack[]

const uniq = (lists: (readonly string[] | undefined)[]): string[] => [...new Set(lists.flatMap((l) => l ?? []))]

/**
 * 팩이 없는 나라(대만·마카오 …)용. 영수증에 영어·한자 라벨이 섞여 찍히는 일이 많아
 * 키워드·날짜 표기는 세 팩을 합치고, OCR 은 PRD 대로 eng 모델만 쓴다
 */
export const COMMON_PACK: LocalePack = {
  id: 'common',
  name: '공통',
  countries: [],
  ocrLangs: ['eng'],
  number: { groupSeparator: ',', decimalSeparator: '.' },
  currencies: PACKS.flatMap((p) => p.currencies),
  totalKeywords: uniq([...PACKS.map((p) => p.totalKeywords), ['總計', '总计', '合計', '應付', '实付']]),
  subtotalKeywords: uniq(PACKS.map((p) => p.subtotalKeywords)),
  taxKeywords: uniq(PACKS.map((p) => p.taxKeywords)),
  excludeKeywords: uniq(PACKS.map((p) => p.excludeKeywords)),
  tenderKeywords: uniq([...PACKS.map((p) => p.tenderKeywords), ['現金收']]),
  changeKeywords: uniq([...PACKS.map((p) => p.changeKeywords), ['找零', '找續']]),
  tax: { mode: 'mixed' },
  tip: { present: true, keywords: uniq(PACKS.map((p) => p.tip.keywords)) },
  dateFormats: uniq(PACKS.map((p) => p.dateFormats)),
  eras: PACKS.flatMap((p) => p.eras ?? []),
  paymentKeywords: {
    cash: uniq(PACKS.map((p) => p.paymentKeywords.cash)),
    card: uniq(PACKS.map((p) => p.paymentKeywords.card)),
  },
}

/** 여행 국가 순서대로 처음 맞는 팩. 없으면 공통 팩 */
export function packForCountries(countries: readonly string[]): LocalePack {
  for (const code of countries) {
    const pack = PACKS.find((p) => p.countries.includes(code.toUpperCase()))
    if (pack !== undefined) return pack
  }
  return COMMON_PACK
}

/** Tesseract 언어 문자열. 팩 모델에 eng 를 늘 붙인다 — 영수증의 숫자·영문 줄 */
export function ocrLangsFor(pack: LocalePack): string {
  return [...new Set([...pack.ocrLangs, 'eng'])].join('+')
}
