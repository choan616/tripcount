// 지출 저장 — 여행 하나의 지출 읽기, 면세 세관 확인 표시, 영수증까지 함께 지우는 삭제. 단건 put 은 화면이 db 를 직접 쓴다
import type { TripCountDatabase } from './index.ts'
import { tripRange } from './index.ts'
import type { Expense } from './schema.ts'

/** 여행 하나의 지출 전부, 쓴 시각순 */
export function listExpenses(db: TripCountDatabase, tripId: string): Promise<Expense[]> {
  return db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange(tripId))
}

/** 지출과 거기 붙은 영수증을 한 트랜잭션으로 지운다 — 주인 없는 영수증 이미지가 저장소에 남지 않게 */
export async function deleteExpense(db: TripCountDatabase, expenseId: string): Promise<void> {
  const tx = db.transaction(['expenses', 'receipts'], 'readwrite')
  const receipts = tx.objectStore('receipts')
  for (const id of await receipts.index('by-expense').getAllKeys(expenseId)) await receipts.delete(id)
  await tx.objectStore('expenses').delete(expenseId)
  await tx.done
}

/** 면세 지출의 세관 확인을 켜거나 끈다. 면세 표시가 그사이 풀린 지출은 건너뛴다 (D-154) */
export async function setTaxFreeChecked(db: TripCountDatabase, expenseIds: readonly string[], checked: boolean): Promise<void> {
  const tx = db.transaction('expenses', 'readwrite')
  for (const id of expenseIds) {
    const expense = await tx.store.get(id)
    if (expense?.taxFree === undefined) continue
    const { checked: _old, ...rest } = expense.taxFree
    await tx.store.put({ ...expense, taxFree: checked ? { ...rest, checked: true } : rest })
  }
  await tx.done
}
