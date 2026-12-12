// IndexedDB 열기와 마이그레이션 — 스키마를 바꿀 때 migrations 끝에 항목을 덧붙인다
import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb'
import type { TripCountDB } from './schema.ts'

export const DB_NAME = 'tripcount'

/**
 * 버전별 마이그레이션. `migrations[i]` 가 버전 i 에서 i+1 로 올린다.
 * 스키마를 바꿀 때는 끝에 **덧붙인다**. 기존 항목은 고치지 않는다 —
 * 구버전 기기가 올라올 때 그 항목들을 차례로 지나기 때문이다.
 *
 * 타입 없는 IDBPDatabase 를 받는다. 옛 항목은 옛 스키마를 그리므로
 * 현재 TripCountDB 타입에 묶으면 인덱스를 뺄 때 옛 항목이 컴파일되지 않는다
 */
export type Migration = (db: IDBPDatabase, tx: IDBPTransaction<unknown, string[], 'versionchange'>) => void

export const migrations: readonly Migration[] = [
  // v1 — 첫 스키마
  (db) => {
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
  },
  // v2 — 복합 인덱스가 덮는 단일 인덱스를 뺀다. 쓰기마다 비용만 더한다.
  // 여행 하나의 전부는 by-trip-spentAt·by-trip-date 를 tripRange() 로 훑는다
  (_db, tx) => {
    tx.objectStore('expenses').deleteIndex('by-trip')
    tx.objectStore('scheduleItems').deleteIndex('by-trip')
  },
]

/** 스키마 버전. 마이그레이션 개수와 같아 한쪽만 올리는 실수가 없다 */
export const DB_VERSION = migrations.length

/** oldVersion 에서 newVersion 까지 차례로 올린다. 테스트가 마이그레이션을 덧붙여 부를 수 있게 뺐다 */
export function runMigrations(
  db: IDBPDatabase,
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
  oldVersion: number,
  newVersion: number,
  list: readonly Migration[] = migrations,
): void {
  for (let v = oldVersion; v < newVersion; v++) list[v]!(db, tx)
}

/**
 * [tripId, …] 복합 인덱스에서 여행 하나에 속한 전부를 고르는 범위.
 * 두 번째 칸은 날짜 문자열이라 '' 부터 '\uffff' 까지면 빠짐없이 들어온다
 */
export function tripRange(tripId: string): IDBKeyRange {
  return IDBKeyRange.bound([tripId, ''], [tripId, '\uffff'])
}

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
    upgrade(db, oldVersion, newVersion, tx) {
      // idb 의 스키마 타입끼리는 변환이 안 돼 타입 없는 쪽으로 넘긴다 (Migration 주석 참고)
      runMigrations(
        db as unknown as IDBPDatabase,
        tx as unknown as IDBPTransaction<unknown, string[], 'versionchange'>,
        oldVersion,
        newVersion ?? DB_VERSION,
      )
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
