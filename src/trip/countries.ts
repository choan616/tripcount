// 여행 만들기(S2)에서 고르는 나라와 기본 통화. 로캘 팩 선택(F-25)의 근거가 되는 ISO 3166-1 코드다
export interface CountryOption {
  code: string
  name: string
  currency: string
}

/** 계획 중인 여행지(일본·포르투갈·대만)와 자주 가는 곳. 없는 나라는 '기타'로 고르고 코드를 직접 넣는다 */
export const COUNTRIES: readonly CountryOption[] = [
  { code: 'JP', name: '일본', currency: 'JPY' },
  { code: 'KR', name: '한국', currency: 'KRW' },
  { code: 'TW', name: '대만', currency: 'TWD' },
  { code: 'PT', name: '포르투갈', currency: 'EUR' },
  { code: 'ES', name: '스페인', currency: 'EUR' },
  { code: 'FR', name: '프랑스', currency: 'EUR' },
  { code: 'IT', name: '이탈리아', currency: 'EUR' },
  { code: 'DE', name: '독일', currency: 'EUR' },
  { code: 'GB', name: '영국', currency: 'GBP' },
  { code: 'US', name: '미국', currency: 'USD' },
  { code: 'CN', name: '중국', currency: 'CNY' },
  { code: 'HK', name: '홍콩', currency: 'HKD' },
  { code: 'TH', name: '태국', currency: 'THB' },
  { code: 'VN', name: '베트남', currency: 'VND' },
  { code: 'PH', name: '필리핀', currency: 'PHP' },
  { code: 'SG', name: '싱가포르', currency: 'SGD' },
  { code: 'AU', name: '호주', currency: 'AUD' },
  { code: 'CA', name: '캐나다', currency: 'CAD' },
]

export function countryByCode(code: string): CountryOption | undefined {
  return COUNTRIES.find((c) => c.code === code.toUpperCase())
}

/** 목록에 있으면 한국어 이름, 없으면 코드 그대로 */
export function countryName(code: string): string {
  return countryByCode(code)?.name ?? code.toUpperCase()
}

/** 통화 고르기 목록 — 나라 표의 통화와 원화, 겹치는 것은 한 번만 */
export const CURRENCIES: readonly string[] = [...new Set(['KRW', ...COUNTRIES.map((c) => c.currency), 'USD'])]
