// 동행자 정산 — 지출마다 낸 사람·나눌 사람으로 사람별 낸 돈·부담할 돈·차액을 내고, 차액을 송금 목록으로 정리한다 (F-23)
import type { Expense, MinorAmount, Traveler, Trip } from '../db/schema.ts'

/** 정산 탭을 보일지 — 동행자가 둘 이상이고 여행에서 정산을 끄지 않았을 때 */
export function settlementOn(trip: Pick<Trip, 'travelers' | 'settlementOff'>): boolean {
  return trip.travelers.length > 1 && trip.settlementOff !== true
}

export interface PersonBalance {
  id: string
  name: string
  /** 이 사람이 결제한 홈 통화 합계 */
  paid: MinorAmount
  /** 나눠서 이 사람 몫으로 떨어진 합계 */
  owed: MinorAmount
  /** paid − owed. 양수면 받을 돈, 음수면 보낼 돈 */
  net: MinorAmount
}

export interface Transfer {
  from: string
  to: string
  amount: MinorAmount
}

export interface Settlement {
  people: PersonBalance[]
  transfers: Transfer[]
  /** 원화가 비어 있어 정산에 넣지 않은 지출 수 */
  excludedCount: number
  /** 사용자가 '정산에서 빼기'로 고른 지출 수 */
  skippedCount: number
}

/**
 * 한 지출의 사람별 몫. 최소 단위 정수로 나누고, 나머지는 나눌 사람을 여행 동행자 순서로 세워 앞사람부터 1씩 더 진다.
 * 몫의 합은 언제나 amount 와 같다. 나눌 사람이 비었으면 낸 사람이 다 진다
 */
export function splitShares(amount: MinorAmount, splitAmong: readonly string[], paidBy: string, order: readonly string[]): Map<string, MinorAmount> {
  const unique = [...new Set(splitAmong)]
  const members = unique.length > 0 ? unique : [paidBy]
  const rank = (id: string): number => {
    const i = order.indexOf(id)
    return i < 0 ? order.length : i
  }
  members.sort((a, b) => rank(a) - rank(b))
  const base = Math.floor(amount / members.length)
  const rest = amount - base * members.length
  return new Map(members.map((id, i) => [id, base + (i < rest ? 1 : 0)] as const))
}

/** 원화가 정해진 지출만 셈하고, 정산에서 빼기로 고른 지출은 건너뛴다. 동행자 목록에 없는 id(지워진 사람)도 '알 수 없는 사람'으로 남겨 합이 맞게 한다 */
export function settle(travelers: readonly Traveler[], expenses: readonly Expense[]): Settlement {
  const order = travelers.map((t) => t.id)
  const people = new Map<string, PersonBalance>(travelers.map((t) => [t.id, { id: t.id, name: t.name, paid: 0, owed: 0, net: 0 }] as const))
  const person = (id: string): PersonBalance => {
    let p = people.get(id)
    if (p === undefined) {
      p = { id, name: '알 수 없는 사람', paid: 0, owed: 0, net: 0 }
      people.set(id, p)
    }
    return p
  }

  let excludedCount = 0
  let skippedCount = 0
  for (const e of expenses) {
    if (e.excludeFromSettlement === true) {
      skippedCount++
      continue
    }
    if (e.amountHome === undefined) {
      excludedCount++
      continue
    }
    person(e.paidBy).paid += e.amountHome
    for (const [id, share] of splitShares(e.amountHome, e.splitAmong, e.paidBy, order)) person(id).owed += share
  }

  const list = [...people.values()].map((p) => ({ ...p, net: p.paid - p.owed }))
  return { people: list, transfers: minimalTransfers(list.map((p) => ({ id: p.id, net: p.net }))), excludedCount, skippedCount }
}

/** 정확히 최소 횟수를 찾는 사람 수 한도. 2^n 표를 만든다 */
const EXACT_LIMIT = 12

/**
 * 차액(합 0)을 송금 목록으로 바꾼다. 차액이 0 이 아닌 사람이 n 명이면 송금은 n − (합이 0 인 묶음 수) 번이 최소다.
 * 12명까지는 그 묶음 수가 가장 많은 나누기를 비트마스크로 찾아 묶음마다 큰 금액끼리 잇고, 넘으면 전체를 큰 금액끼리 잇는다(최대 n − 1 번)
 */
export function minimalTransfers(balances: readonly { id: string; net: MinorAmount }[]): Transfer[] {
  const open = balances.filter((b) => b.net !== 0)
  if (open.length === 0) return []
  if (open.length > EXACT_LIMIT) return greedy(open)

  const n = open.length
  const size = 1 << n
  const sum = new Array<number>(size).fill(0)
  const best = new Array<number>(size).fill(0)
  const last = new Array<number>(size).fill(-1)
  for (let mask = 1; mask < size; mask++) {
    const low = Math.log2(mask & -mask)
    sum[mask] = sum[mask & (mask - 1)]! + open[low]!.net
    let top = -1
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue
      const v = best[mask ^ (1 << i)]!
      if (v > top) {
        top = v
        last[mask] = i
      }
    }
    best[mask] = top + (sum[mask] === 0 ? 1 : 0)
  }

  // 마지막에 뺀 사람을 거꾸로 따라가면, 앞에서부터의 누적 합이 0 이 되는 곳마다 묶음이 끝나는 순서가 나온다
  const sequence: number[] = []
  for (let mask = size - 1; mask !== 0; mask ^= 1 << last[mask]!) sequence.push(last[mask]!)
  sequence.reverse()

  const transfers: Transfer[] = []
  let group: { id: string; net: MinorAmount }[] = []
  let running = 0
  for (const i of sequence) {
    group.push(open[i]!)
    running += open[i]!.net
    if (running === 0) {
      transfers.push(...greedy(group))
      group = []
    }
  }
  // 보낼 사람, 받을 사람 순으로 원래 순서대로 보여 준다
  const rank = new Map(balances.map((b, i) => [b.id, i] as const))
  return transfers.sort((x, y) => rank.get(x.from)! - rank.get(y.from)! || rank.get(x.to)! - rank.get(y.to)!)
}

/** 보낼 사람 중 가장 큰 금액과 받을 사람 중 가장 큰 금액을 잇기를 반복한다. 금액이 같으면 원래 순서 */
function greedy(balances: readonly { id: string; net: MinorAmount }[]): Transfer[] {
  const pick = (sign: 1 | -1): { id: string; left: number }[] =>
    balances
      .map((b, i) => ({ id: b.id, left: b.net * sign, i }))
      .filter((b) => b.left > 0)
      .sort((a, b) => b.left - a.left || a.i - b.i)
  const givers = pick(-1)
  const takers = pick(1)
  const out: Transfer[] = []
  let g = 0
  let t = 0
  while (g < givers.length && t < takers.length) {
    const giver = givers[g]!
    const taker = takers[t]!
    const amount = Math.min(giver.left, taker.left)
    out.push({ from: giver.id, to: taker.id, amount })
    giver.left -= amount
    taker.left -= amount
    if (giver.left === 0) g++
    if (taker.left === 0) t++
  }
  return out
}
