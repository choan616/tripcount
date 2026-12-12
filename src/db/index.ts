// IndexedDB 열기와 마이그레이션 — 버전을 올릴 때 DB_VERSION 과 upgrade 블록을 같이 고친다
import { openDB, type IDBPDatabase } from 'idb'
import type { TripCountDB } from './schema.ts'

export const DB_NAME = 'tripcount'

/**
 * 스키마 버전. 올릴 때는 아래 `upgrade` 에 `if (oldVersion < N)` 블록을 **덧붙인다**.
 * 기존 블록은 고치지 않는다 — 구버전 기기가 올라올 때 그 블록을 차례로 지나기 때문이다.
 */
export const DB_VERSION = 1

export type TripCountDatabase = IDBPDatabase<TripCountDB>

/** 연결 하나를 돌려 쓴다. 여는 값이 비싸고(마이그레이션) 동시에 여러 개 열 이유가 없다 */
let connection: Promise<TripCountDatabase> | null = null

/**
 * 다른 탭이 더 높은 버전으로 올리면서 이 탭의 연결을 닫게 했다.
 * 이 탭의 코드는 옛 DB_VERSION 을 들고 있어 다시 열면 VersionError 다. 새로고침으로만 풀린다
 */
let reloadRequired = false

export class ReloadRequiredError extends Error {
  constructor() {
    super('다른 탭에서 앱이 새 버전으로 올라갔다. 새로고침이 필요하다')
    this.name = 'ReloadRequiredError'
  }
}

/** 화면이 '새로고침 필요' 안내를 띄울지 판단할 때 쓴다 */
export function isReloadRequired(): boolean {
  return reloadRequired
}

export function openTripCountDB(): Promise<TripCountDatabase> {
  if (reloadRequired) return Promise.reject(new ReloadRequiredError())
  connection ??= openDB<TripCountDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const trips = db.createObjectStore('trips', { keyPath: 'id' })
        trips.createIndex('by-startDate', 'startDate')

        const schedule = db.createObjectStore('scheduleItems', { keyPath: 'id' })
        schedule.createIndex('by-trip', 'tripId')
        schedule.createIndex('by-trip-date', ['tripId', 'date'])

        const expenses = db.createObjectStore('expenses', { keyPath: 'id' })
        expenses.createIndex('by-trip', 'tripId')
        // 날짜 구간으로 훑는다 — S3 날짜별 합계, S9 일자별 막대
        expenses.createIndex('by-trip-spentAt', ['tripId', 'spentAt'])
        expenses.createIndex('by-trip-category', ['tripId', 'categoryId'])
        expenses.createIndex('by-schedule', 'scheduleItemId')

        const receipts = db.createObjectStore('receipts', { keyPath: 'id' })
        receipts.createIndex('by-expense', 'expenseId')

        const categories = db.createObjectStore('categories', { keyPath: 'id' })
        categories.createIndex('by-order', 'order')

        db.createObjectStore('merchantRules', { keyPath: 'pattern' })
        db.createObjectStore('exchangeRates', { keyPath: ['date', 'base', 'quote'] })
        db.createObjectStore('settings', { keyPath: 'key' })
      }
    },
    blocked() {
      // 다른 탭이 옛 버전을 쥐고 있어 올라가지 못한다. 그 탭이 닫히면 저절로 이어진다
      console.warn('[db] 다른 탭이 열려 있어 스키마를 올리지 못한다')
    },
    blocking(_currentVersion, blockedVersion) {
      // 다른 탭이 새 버전을 열려 한다. 이 연결을 닫지 않으면 그쪽이 계속 막힌다.
      // 진행 중이던 트랜잭션은 close() 전에 끝나므로 쓰던 데이터는 잃지 않는다.
      // 삭제(blockedVersion 이 null)는 같은 버전으로 다시 열 수 있으니 표시를 남기지 않는다
      if (blockedVersion !== null) reloadRequired = true
      void closeTripCountDB()
    },
    terminated() {
      // 브라우저가 연결을 끊었다(저장소 정리 등). 다음 호출에서 다시 연다
      connection = null
    },
  }).catch((error: unknown) => {
    // 거부된 Promise 를 들고 있으면 새로고침 전까지 같은 실패만 돌려준다. 다음 호출이 다시 열게 비운다
    connection = null
    throw error
  })
  return connection
}

/** 연결을 닫는다. 백업 복원처럼 DB 를 갈아 끼울 때와 테스트에서 쓴다 */
export async function closeTripCountDB(): Promise<void> {
  const open = connection
  connection = null
  if (open !== null) (await open).close()
}
