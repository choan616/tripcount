// 분류 관리(F-17) — 기본 분류 채우기, 사용자 분류 추가·이름 바꾸기·순서·삭제
import defaults from '../data/categories.json'
import type { TripCountDatabase } from './index.ts'
import type { Category } from './schema.ts'

/** 기본 분류. 지울 수 없고 이름도 고정이다 — 영수증 분류 추천 사전(F-11)이 이 id 를 가리킨다 */
export const DEFAULT_CATEGORIES: readonly Category[] = defaults.map((c) => ({ ...c, isDefault: true }))

export class CategoryInUseError extends Error {
  constructor(readonly count: number) {
    super(`이 분류를 쓰는 지출이 ${count}건 있다`)
    this.name = 'CategoryInUseError'
  }
}

/**
 * 빠진 기본 분류만 넣는다. 이미 있는 것은 건드리지 않아 사용자가 바꾼 순서가 남는다.
 * 마이그레이션이 아니라 열 때마다 부른다 — 기본 분류를 나중에 하나 더해도 버전을 올릴 필요가 없다
 */
export async function ensureDefaultCategories(db: TripCountDatabase): Promise<void> {
  const tx = db.transaction('categories', 'readwrite')
  const have = new Set(await tx.store.getAllKeys())
  for (const category of DEFAULT_CATEGORIES) if (!have.has(category.id)) await tx.store.put(category)
  await tx.done
}

export async function listCategories(db: TripCountDatabase): Promise<Category[]> {
  await ensureDefaultCategories(db)
  return db.getAllFromIndex('categories', 'by-order')
}

/** 이름 앞뒤 공백을 자르고, 비었거나 이미 있는 이름이면 이유를 돌려준다 */
export function validateCategoryName(name: string, existing: readonly Category[], exceptId?: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return '이름을 적어 주세요'
  if (trimmed.length > 20) return '20자 안으로 적어 주세요'
  if (existing.some((c) => c.id !== exceptId && c.name === trimmed)) return '같은 이름의 분류가 있어요'
  return null
}

export async function addCategory(db: TripCountDatabase, name: string, color: string): Promise<Category> {
  const all = await listCategories(db)
  const reason = validateCategoryName(name, all)
  if (reason !== null) throw new Error(reason)
  const category: Category = {
    id: `user-${crypto.randomUUID()}`,
    name: name.trim(),
    icon: 'tag',
    color,
    isDefault: false,
    order: Math.max(-1, ...all.map((c) => c.order)) + 1,
  }
  await db.put('categories', category)
  return category
}

export async function updateCategory(db: TripCountDatabase, id: string, patch: { name: string; color: string }): Promise<void> {
  const all = await listCategories(db)
  const target = all.find((c) => c.id === id)
  if (target === undefined) throw new Error('없는 분류')
  if (target.isDefault) throw new Error('기본 분류는 바꿀 수 없어요')
  const reason = validateCategoryName(patch.name, all, id)
  if (reason !== null) throw new Error(reason)
  await db.put('categories', { ...target, name: patch.name.trim(), color: patch.color })
}

/** 위(-1)·아래(+1) 이웃과 order 를 맞바꾼다. 끝에서 더 가려 하면 그대로 둔다 */
export async function moveCategory(db: TripCountDatabase, id: string, direction: -1 | 1): Promise<void> {
  const all = await listCategories(db)
  const i = all.findIndex((c) => c.id === id)
  const j = i + direction
  if (i < 0 || j < 0 || j >= all.length) return
  const a = all[i]!
  const b = all[j]!
  const tx = db.transaction('categories', 'readwrite')
  // order 가 겹쳐 있어도(옛 데이터) 자리 번호로 다시 매겨 확실히 바뀌게 한다
  await tx.store.put({ ...a, order: j })
  await tx.store.put({ ...b, order: i })
  for (const [k, c] of all.entries()) if (k !== i && k !== j && c.order !== k) await tx.store.put({ ...c, order: k })
  await tx.done
}

/** 사용자 분류만 지운다. 쓰는 지출이 있으면 CategoryInUseError — 지출의 분류가 빈칸이 되면 결산에서 빠진다 */
export async function deleteCategory(db: TripCountDatabase, id: string): Promise<void> {
  const tx = db.transaction(['categories', 'expenses'], 'readwrite')
  const target = await tx.objectStore('categories').get(id)
  if (target === undefined) return
  if (target.isDefault) throw new Error('기본 분류는 지울 수 없어요')
  let count = 0
  let cursor = await tx.objectStore('expenses').openCursor()
  while (cursor !== null) {
    if (cursor.value.categoryId === id) count++
    cursor = await cursor.continue()
  }
  if (count > 0) {
    tx.abort()
    // abort 한 트랜잭션의 done 은 거부된다. 원인은 우리가 던지는 오류다
    await tx.done.catch(() => undefined)
    throw new CategoryInUseError(count)
  }
  await tx.objectStore('categories').delete(id)
  await tx.done
}

/** 사용자 분류 색 고르기 — 기본 분류 색과 같은 팔레트 */
export const CATEGORY_COLORS: readonly string[] = [...new Set(DEFAULT_CATEGORIES.map((c) => c.color))]
