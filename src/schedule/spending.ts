// S3 일정 탭의 지출 묶음 — 날짜 칩 하나에 보일 지출을 일정별·미배정으로 나누고 그날 합계를 낸다
import type { Expense, ScheduleItem } from '../db/schema.ts'
import { sumSpending, type SpendingTotal } from '../expense/convert.ts'
import type { DayTab } from './days.ts'

export interface DaySpending {
  /** 일정 id → 그 일정에 붙은 지출(시간순) */
  byItem: Map<string, Expense[]>
  /** 이 칩 날짜에 쓴, 일정이 없는 지출(시간순) */
  unassigned: Expense[]
  total: SpendingTotal
}

/**
 * 일정에 붙은 지출은 일정을 따라간다(지출 날짜가 달라도 그 일정 칩에 보인다).
 * 일정이 없거나 가리키는 일정이 지워진 지출은 지출 날짜의 칩 미배정에 둔다.
 * '기간 밖' 칩은 여행 칩 어디에도 안 드는 날짜의 미배정을 모은다 — 지출을 숨기지 않는다
 */
export function daySpending(tab: DayTab, tabs: readonly DayTab[], tabItems: readonly ScheduleItem[], allItems: readonly ScheduleItem[], expenses: readonly Expense[]): DaySpending {
  const inTab = new Set(tabItems.map((i) => i.id))
  const known = new Set(allItems.map((i) => i.id))
  const covered = new Set(tabs.flatMap((t) => t.dates))
  const dates = new Set(tab.dates)
  const byItem = new Map<string, Expense[]>()
  const unassigned: Expense[] = []
  const shown: Expense[] = []
  const sorted = [...expenses].sort((a, b) => (a.spentAt < b.spentAt ? -1 : a.spentAt > b.spentAt ? 1 : 0))
  for (const e of sorted) {
    const linked = e.scheduleItemId !== undefined && known.has(e.scheduleItemId) ? e.scheduleItemId : null
    if (linked !== null) {
      if (!inTab.has(linked)) continue
      byItem.set(linked, [...(byItem.get(linked) ?? []), e])
    } else {
      const day = e.spentAt.slice(0, 10)
      const mine = tab.key === 'outside' ? !covered.has(day) : dates.has(day)
      if (!mine) continue
      unassigned.push(e)
    }
    shown.push(e)
  }
  return { byItem, unassigned, total: sumSpending(shown) }
}
