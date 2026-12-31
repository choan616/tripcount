// IndexedDB 엔티티 타입과 스토어·인덱스 정의. 데이터 모델의 근거는 docs/PRD.md
import type { DBSchema } from 'idb'

/** 'YYYY-MM-DD' */
export type IsoDate = string
/** 'YYYY-MM-DDTHH:mm' — 시간대 없는 현지 시각. 여행지 시각으로 읽고 쓴다 */
export type IsoDateTime = string
/** 'HH:mm' */
export type ClockTime = string
/** ISO 4217 통화 코드 (KRW, JPY, USD …) */
export type CurrencyCode = string

/**
 * 금액은 **통화 최소 단위 정수**다. 원·엔은 그대로, 달러·유로는 센트.
 * 부동소수점 오차를 피하려는 것이고, 소수 자릿수는 통화마다 달라서
 * 보여 줄 때만 `src/money.ts` 의 통화 코드 표로 나눈다 (decisions.md D-09).
 */
export type MinorAmount = number

export interface Traveler {
  id: string
  name: string
}

export interface Trip {
  id: string
  name: string
  /** 준비 지출을 받기 시작하는 날. 비우면 startDate 와 같게 본다 (F-06) */
  prepStartDate?: IsoDate
  /** 비워 둘 수 있다 — 날짜가 없으면 '계획 중' 여행이다 (F-01) */
  startDate?: IsoDate
  endDate?: IsoDate
  /** ISO 3166-1 alpha-2. 로캘 팩을 고르는 근거다 (F-25) */
  countries: string[]
  baseCurrency: CurrencyCode
  /** 환산해 합산할 통화. 기본 KRW */
  homeCurrency: CurrencyCode
  /** homeCurrency 기준 (F-13) */
  budget?: MinorAmount
  travelers: Traveler[]
  /** true 면 이 여행은 동행자 정산을 하지 않는다 — 정산 탭과 S6 의 낸 사람·나눌 사람을 숨긴다. 없으면 정산한다 (F-23) */
  settlementOff?: boolean
  /** 여행지 테마 (F-26, v1). 없으면 기본 테마 */
  themeSlug?: string
  createdAt: IsoDateTime
}

export interface ScheduleItem {
  id: string
  tripId: string
  date: IsoDate
  /** 영수증 시각을 일정에 붙일 때 쓰는 범위 (F-04) */
  startTime?: ClockTime
  endTime?: ClockTime
  title: string
  place?: string
  /** 구글 장소 ID와 좌표 (F-28, v1) */
  placeId?: string
  lat?: number
  lng?: number
  /** 이 일정까지 가는 교통편. 가로 카드 앞면에 크게 보인다 (D-153) */
  transit?: string
  /** 휴무일·옷차림처럼 가기 전에 알아 둘 것. 가로 카드 뒷면에 보인다 (D-153) */
  tips?: string
  memo?: string
  /** 이 일정을 만든 찜한 장소 id (D-142). 가고 싶은 곳은 이 표시가 있는 동안 찜한 장소의 '일정에 넣은 곳'에 보인다 */
  savedPlaceId?: string
  /** 같은 날 안에서의 순서 */
  order: number
}

export type PaymentMethod = 'cash' | 'card'
export type ExpensePhase = 'prep' | 'trip' | 'after'
export type ExpenseSource = 'manual' | 'ocr'

/** 일본 면세(리펀드)로 산 지출. 세금을 내고 산 뒤 출국 때 세관 확인을 받아야 돌려받는다 (F-31, D-154) */
export interface TaxFree {
  /** 매장에서 보여 준 여권의 주인. Traveler.id */
  passport: string
  /** 매장에서 환급받을 방법까지 등록했다 */
  registered?: true
  /** 출국 날 공항 세관 확인을 마쳤다 */
  checked?: true
}

export interface Expense {
  id: string
  tripId: string
  /** 비어 있으면 그날의 '미배정' (F-04) */
  scheduleItemId?: string
  /** 지출한 통화의 금액 */
  amount: MinorAmount
  currency: CurrencyCode
  /**
   * 현금만 채운다. 지출 시점 환율을 함께 남겨 두면 환율이 바뀌어도 결산이 흔들리지 않는다.
   * 카드는 비우고 amountHome 을 사용자가 명세서를 보고 직접 넣는다 (F-12)
   */
  rateToHome?: number
  /** 비어 있으면 '원화 미확정'으로 표시한다 (F-12) */
  amountHome?: MinorAmount
  /** Traveler.id */
  paidBy: string
  /** Traveler.id 목록. 기본은 전원 균등 분할 (F-23) */
  splitAmong: string[]
  /** true 면 결산에는 넣고 동행자 정산에서는 뺀다(가족 여행의 항공권처럼 나누지 않는 지출) */
  excludeFromSettlement?: boolean
  categoryId: string
  paymentMethod: PaymentMethod
  /** 날짜로 자동 지정하고 수동 변경할 수 있다 (F-06) */
  phase: ExpensePhase
  spentAt: IsoDateTime
  merchant?: string
  memo?: string
  source: ExpenseSource
  /** 면세로 산 것만 있다 (D-154) */
  taxFree?: TaxFree
  /** OCR 결과를 사용자가 아직 확인하지 않았다 — S7 에서 '확인 필요'인 채로 저장한 것 */
  needsReview?: boolean
  /** 구글 시트로 보낸 시각 (F-20, v1) */
  syncedAt?: IsoDateTime
  /** 공유 여행에서 영수증 사진을 올린 드라이브 파일. 동행자 기기는 이 링크로 사진을 연다 (D-61) */
  receiptPhoto?: SharedReceiptPhoto
  createdAt: IsoDateTime
}

/** 드라이브에 올린 영수증 사진 하나. 올린 기기만 바꾸거나 지운다 (D-61) */
export interface SharedReceiptPhoto {
  fileId: string
  /** 드라이브에서 사진을 여는 주소(webViewLink) */
  url: string
  /** 올린 사진의 Receipt.id. 사진을 바꾸면 영수증 id 가 바뀌어 다시 올린다 */
  receiptId: string
  /** 올린 기기 id(device.id) */
  deviceId: string
}

export interface Receipt {
  id: string
  expenseId: string
  /** 압축한 원본 이미지 (F-09) */
  image: Blob
  /** 파싱 규칙을 고친 뒤 과거 영수증으로 회귀 테스트를 돌리려고 남긴다 */
  ocrText: string
  /** 0~100. Tesseract 의 평균 신뢰도 */
  ocrConfidence: number
  /** 파서가 뽑은 필드와 후보 (F-10 강조 표시의 근거) */
  parsedFields: Record<string, unknown>
  createdAt: IsoDateTime
}

export interface Category {
  id: string
  name: string
  icon: string
  color: string
  isDefault: boolean
  order: number
}

/** 사용자가 고친 가게명 → 분류 매핑. 다음 추천에 쓴다 (F-11, v1) */
export interface MerchantRule {
  pattern: string
  categoryId: string
  hitCount: number
  updatedAt: IsoDateTime
}

/** 하루 1회 캐시한 환율. 오프라인이면 마지막 값을 쓴다 (F-12) */
export interface ExchangeRate {
  date: IsoDate
  base: CurrencyCode
  quote: CurrencyCode
  rate: number
  source: 'api' | 'manual'
}

/** 여행 준비물 하나 (F-18). 항목마다 따로 공유로 맞춰 두 사람이 다른 항목을 동시에 체크해도 덮이지 않는다 (D-85) */
export interface ChecklistItem {
  id: string
  tripId: string
  text: string
  done: boolean
  /** 묶인 그룹. 없거나 그룹이 지워졌으면 '기타'에 보인다 */
  groupId?: string
  /** '나만' 챙기는 것. 이 기기에만 있고 공유 파일에 올리지 않는다. 없으면 '함께'(공유 여행에서 두 폰이 같이 보고 같이 체크) (D-107) */
  mine?: true
  /** 여행 안에서의 순서. 새 항목은 끝에 붙는다 */
  order: number
  createdAt: IsoDateTime
}

/** 준비물 그룹(서류·전자기기 등). 공유 여행에서는 그룹도 하나씩 맞춰진다 (D-85) */
export interface ChecklistGroup {
  id: string
  tripId: string
  name: string
  order: number
  createdAt: IsoDateTime
}

/**
 * 찜한 장소 하나 (D-133·138·142). 날짜를 정하지 않고 모아 둔 '가고 싶은 곳'은 일정에 넣으면 일정(ScheduleItem.savedPlaceId 로 이어짐)이 되고
 * '가고 싶은 곳' 목록에서 '일정에 넣은 곳' 목록으로 옮겨 보인다. 그 일정을 빼면(지우면) 다시 가고 싶은 곳이다.
 * repeat 이면 호텔처럼 여러 번 가는 '자주 가는 곳'이라 일정에 넣어도 가고 싶은 곳 쪽에 남는다. 공유 여행에서는 하나씩 맞춰진다
 */
export interface SavedPlace {
  id: string
  tripId: string
  title: string
  place?: string
  lat?: number
  lng?: number
  memo?: string
  /** 자주 가는 곳(D-138). 일정에 넣어도 가고 싶은 곳 목록에서 빠지지 않는다. 없으면 가고 싶은 곳 */
  repeat?: true
  /** 모음 안 순서. 새 장소는 끝에 붙는다 */
  order: number
  createdAt: IsoDateTime
}

/** 환율 공급원, API 키, 마지막 백업 시각 등 앱 설정 (S10) */
export interface Setting {
  key: string
  value: unknown
}

export interface TripCountDB extends DBSchema {
  trips: {
    key: string
    value: Trip
    /** startDate 가 없는 '계획 중' 여행은 이 인덱스에 안 들어온다 */
    indexes: { 'by-startDate': IsoDate }
  }
  scheduleItems: {
    key: string
    value: ScheduleItem
    /** 여행 하나 전부는 by-trip-date 를 tripRange() 로 훑는다 */
    indexes: { 'by-trip-date': [string, IsoDate] }
  }
  expenses: {
    key: string
    value: Expense
    /** 여행 하나 전부는 by-trip-spentAt 를 tripRange() 로 훑는다 */
    indexes: {
      'by-trip-spentAt': [string, IsoDateTime]
      'by-trip-category': [string, string]
      'by-schedule': string
    }
  }
  receipts: {
    key: string
    value: Receipt
    indexes: { 'by-expense': string }
  }
  categories: {
    key: string
    value: Category
    indexes: { 'by-order': number }
  }
  merchantRules: {
    key: string
    value: MerchantRule
  }
  exchangeRates: {
    /** [date, base, quote] 복합 키 */
    key: [IsoDate, CurrencyCode, CurrencyCode]
    value: ExchangeRate
  }
  settings: {
    key: string
    value: Setting
  }
  checklistItems: {
    key: string
    value: ChecklistItem
    indexes: { 'by-trip': string }
  }
  checklistGroups: {
    key: string
    value: ChecklistGroup
    indexes: { 'by-trip': string }
  }
  savedPlaces: {
    key: string
    value: SavedPlace
    indexes: { 'by-trip': string }
  }
}
