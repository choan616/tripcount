// 동행자 정산 테스트 — 손으로 계산한 사람별 차액·송금 목록과 맞는지, 나머지 처리와 최소 송금 횟수
import { describe, expect, it } from 'vitest'
import type { Expense, Traveler } from '../db/schema.ts'
import { minimalTransfers, settle, settlementOn, splitShares } from './settle.ts'

const travelers: Traveler[] = [
  { id: 'a', name: '초안' },
  { id: 'b', name: '민지' },
  { id: 'c', name: '준호' },
]

let seq = 0
function e(amountHome: number | undefined, paidBy: string, splitAmong: string[]): Expense {
  seq++
  const expense: Expense = {
    id: `e${seq}`, tripId: 't', amount: amountHome ?? 1000, currency: amountHome === undefined ? 'JPY' : 'KRW',
    paidBy, splitAmong, categoryId: 'food', paymentMethod: 'cash', phase: 'trip', spentAt: '2026-03-12T12:00', source: 'manual', createdAt: '2026-03-12T12:00',
  }
  if (amountHome !== undefined) expense.amountHome = amountHome
  return expense
}

describe('splitShares', () => {
  it('나누어떨어지지 않으면 동행자 순서 앞사람부터 1원씩 더 진다', () => {
    expect([...splitShares(100, ['c', 'a', 'b'], 'a', ['a', 'b', 'c'])]).toEqual([['a', 34], ['b', 33], ['c', 33]])
    expect([...splitShares(101, ['c', 'b'], 'a', ['a', 'b', 'c'])]).toEqual([['b', 51], ['c', 50]])
  })

  it('몫의 합은 금액과 같다', () => {
    for (const amount of [1, 2, 7, 999, 100_000]) {
      const sum = [...splitShares(amount, ['a', 'b', 'c'], 'a', ['a', 'b', 'c']).values()].reduce((s, v) => s + v, 0)
      expect(sum).toBe(amount)
    }
  })

  it('나눌 사람이 비면 낸 사람이 다 지고, 같은 사람이 두 번 있어도 한 번만 센다', () => {
    expect([...splitShares(500, [], 'b', ['a', 'b'])]).toEqual([['b', 500]])
    expect([...splitShares(500, ['a', 'a', 'b'], 'a', ['a', 'b'])]).toEqual([['a', 250], ['b', 250]])
  })
})

describe('settle — 손계산 예시', () => {
  it('셋이 간 여행', () => {
    // 숙소 300,000 초안 결제, 셋이 나눔 → 각 100,000
    // 저녁 90,000 민지 결제, 셋이 나눔 → 각 30,000
    // 택시 20,000 준호 결제, 초안·준호만 → 각 10,000
    // 기념품 15,000 민지 결제, 민지 혼자
    // 낸 돈: 초안 300,000 / 민지 105,000 / 준호 20,000
    // 부담: 초안 140,000 / 민지 145,000 / 준호 140,000
    // 차액: 초안 +160,000 / 민지 −40,000 / 준호 −120,000
    // 송금: 준호 → 초안 120,000, 민지 → 초안 40,000
    const result = settle(travelers, [e(300_000, 'a', ['a', 'b', 'c']), e(90_000, 'b', ['a', 'b', 'c']), e(20_000, 'c', ['a', 'c']), e(15_000, 'b', ['b'])])
    expect(result.people.map((p) => [p.id, p.paid, p.owed, p.net])).toEqual([
      ['a', 300_000, 140_000, 160_000],
      ['b', 105_000, 145_000, -40_000],
      ['c', 20_000, 140_000, -120_000],
    ])
    expect(result.transfers).toEqual([
      { from: 'b', to: 'a', amount: 40_000 },
      { from: 'c', to: 'a', amount: 120_000 },
    ])
    expect(result.excludedCount).toBe(0)
  })

  it('나머지가 생기는 금액도 차액 합이 0 이다', () => {
    // 10,000 을 셋이: 3,334 / 3,333 / 3,333. 초안 결제 → 초안 +6,666, 민지 −3,333, 준호 −3,333
    const result = settle(travelers, [e(10_000, 'a', ['a', 'b', 'c'])])
    expect(result.people.map((p) => p.net)).toEqual([6_666, -3_333, -3_333])
    expect(result.transfers).toEqual([
      { from: 'b', to: 'a', amount: 3_333 },
      { from: 'c', to: 'a', amount: 3_333 },
    ])
  })

  it('원화가 비어 있는 지출은 빼고 건수만 센다', () => {
    const result = settle(travelers, [e(undefined, 'a', ['a', 'b']), e(6_000, 'b', ['a', 'b'])])
    expect(result.excludedCount).toBe(1)
    expect(result.transfers).toEqual([{ from: 'a', to: 'b', amount: 3_000 }])
  })

  it('서로 낸 만큼 졌으면 송금이 없다', () => {
    const result = settle(travelers.slice(0, 2), [e(5_000, 'a', ['a', 'b']), e(5_000, 'b', ['a', 'b'])])
    expect(result.transfers).toEqual([])
  })

  it('동행자 목록에 없는 사람도 셈에 남긴다', () => {
    const result = settle(travelers.slice(0, 1), [e(2_000, 'a', ['a', 'z'])])
    expect(result.people.map((p) => [p.name, p.net])).toEqual([['초안', 1_000], ['알 수 없는 사람', -1_000]])
  })
})

describe('minimalTransfers', () => {
  it('합이 0 인 작은 묶음을 찾아 송금 횟수를 줄인다', () => {
    // a −5, b −3, c +3, d +5 → 큰 금액끼리 이어도 2번이지만, 짝 두 개로 나뉘는지 본다
    const pairs = minimalTransfers([
      { id: 'a', net: -5 }, { id: 'b', net: -3 }, { id: 'c', net: 3 }, { id: 'd', net: 5 },
    ])
    expect(pairs).toHaveLength(2)
    expect(pairs).toEqual(expect.arrayContaining([{ from: 'a', to: 'd', amount: 5 }, { from: 'b', to: 'c', amount: 3 }]))

    // 합이 0 인 묶음 셋: (−2,+2) / (−3,+3) / (−4,+1,+3) → 7명 − 3묶음 = 4번
    // 큰 금액끼리만 이으면 묶음이 깨져 6번이 된다(p→r, p→v, u→v, u→t, s→t, s→q)
    const triple = minimalTransfers([
      { id: 'p', net: -4 }, { id: 'q', net: 1 }, { id: 'r', net: 3 }, { id: 's', net: -2 }, { id: 't', net: 2 }, { id: 'u', net: -3 }, { id: 'v', net: 3 },
    ])
    expect(triple).toHaveLength(4)
  })

  it('보낸 돈과 받은 돈이 차액과 맞는다', () => {
    const balances = [
      { id: 'a', net: 7_200 }, { id: 'b', net: -1_100 }, { id: 'c', net: -4_300 }, { id: 'd', net: 900 }, { id: 'e', net: -2_700 },
    ]
    const transfers = minimalTransfers(balances)
    const moved = new Map<string, number>()
    for (const t of transfers) {
      expect(t.amount).toBeGreaterThan(0)
      moved.set(t.from, (moved.get(t.from) ?? 0) - t.amount)
      moved.set(t.to, (moved.get(t.to) ?? 0) + t.amount)
    }
    for (const b of balances) expect(moved.get(b.id) ?? 0).toBe(b.net)
    expect(transfers.length).toBeLessThanOrEqual(balances.length - 1)
  })

  it('12명이 넘으면 큰 금액끼리 이어도 차액이 맞는다', () => {
    const balances = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, net: i < 7 ? -(i + 1) * 100 : (i - 6) * 100 }))
    const transfers = minimalTransfers(balances)
    const total = transfers.reduce((s, t) => s + t.amount, 0)
    expect(total).toBe(2_800)
    expect(transfers.length).toBeLessThanOrEqual(13)
  })
})

describe('정산에서 빼기·정산 끄기', () => {
  it('빼기로 고른 지출은 차액과 송금에 넣지 않고 따로 센다', () => {
    const flight = e(600_000, 'a', ['a', 'b', 'c'])
    flight.excludeFromSettlement = true
    const result = settle(travelers, [flight, e(90_000, 'b', ['a', 'b', 'c'])])
    expect(result.skippedCount).toBe(1)
    expect(result.excludedCount).toBe(0)
    expect(result.people.map((p) => p.net)).toEqual([-30_000, 60_000, -30_000])
    expect(result.transfers.reduce((s, t) => s + t.amount, 0)).toBe(60_000)
  })

  it('미확정이면서 빼기로 고른 지출은 빼기로만 센다', () => {
    const x = e(undefined, 'a', ['a', 'b'])
    x.excludeFromSettlement = true
    const result = settle(travelers, [x])
    expect(result.skippedCount).toBe(1)
    expect(result.excludedCount).toBe(0)
  })

  it('동행자가 둘 이상이고 끄지 않았을 때만 정산한다', () => {
    expect(settlementOn({ travelers })).toBe(true)
    expect(settlementOn({ travelers, settlementOff: true })).toBe(false)
    expect(settlementOn({ travelers: [travelers[0]!] })).toBe(false)
  })
})
