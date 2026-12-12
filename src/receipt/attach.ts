// S6 에서 지출을 저장할 때 영수증 사진을 함께 붙이거나 바꾸거나 뗀다. 지출과 사진은 한 트랜잭션에 넣는다 (F-09)
import type { TripCountDatabase } from '../db/index.ts'
import type { Expense, Receipt } from '../db/schema.ts'

/** keep: 그대로, replace: 새 사진(이미 줄인 것)으로 바꿈, remove: 뗌 */
export type PhotoChange = { kind: 'keep' } | { kind: 'replace'; image: Blob } | { kind: 'remove' }

export async function saveExpenseWithPhoto(
  db: TripCountDatabase,
  expense: Expense,
  photo: PhotoChange,
  ctx: { now: string; newId?: () => string },
): Promise<void> {
  const tx = db.transaction(['expenses', 'receipts'], 'readwrite')
  await tx.objectStore('expenses').put(expense)
  if (photo.kind !== 'keep') {
    const receipts = tx.objectStore('receipts')
    for (const id of await receipts.index('by-expense').getAllKeys(expense.id)) await receipts.delete(id)
    if (photo.kind === 'replace') {
      // 손으로 붙인 사진은 OCR 을 돌리지 않았다. 빈 OCR 값으로 남겨 S7 에서 온 영수증과 구별한다
      const receipt: Receipt = {
        id: ctx.newId?.() ?? crypto.randomUUID(),
        expenseId: expense.id,
        image: photo.image,
        ocrText: '',
        ocrConfidence: 0,
        parsedFields: { attachedBy: 'manual' },
        createdAt: ctx.now,
      }
      await receipts.put(receipt)
    }
  }
  await tx.done
}
