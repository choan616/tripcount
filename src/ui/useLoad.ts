// 화면이 DB 에서 읽어 오는 값의 상태(읽는 중·값·오류)와 다시 읽기를 한 곳에서 다루는 훅
import { useCallback, useEffect, useState } from 'react'
import { openTripCountDB, type TripCountDatabase } from '../db/index.ts'

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: unknown }

type Keyed<T> = LoadState<T> & { key: string }

/**
 * load 를 deps 가 바뀔 때마다 부른다. 늦게 온 이전 결과가 새 결과를 덮지 않게 버린다.
 * deps 가 바뀌면 이전 값을 보여 주지 않고 읽는 중으로 돌아간다 — 다른 여행의 값으로 폼이 채워지면 안 된다.
 * reload() 는 저장·삭제 뒤 같은 화면을 새로 그릴 때 쓰고, 새 값이 올 때까지 이전 값을 그대로 둔다
 */
export function useLoad<T>(
  load: (db: TripCountDatabase) => Promise<T>,
  deps: readonly (string | number | boolean | null | undefined)[],
): [LoadState<T>, () => void] {
  const key = JSON.stringify(deps)
  const [state, setState] = useState<Keyed<T>>({ status: 'loading', key })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    openTripCountDB()
      .then(load)
      .then((data) => {
        if (alive) setState({ status: 'ready', data, key })
      })
      .catch((error: unknown) => {
        if (alive) setState({ status: 'error', error, key })
      })
    return () => {
      alive = false
    }
    // load 는 매 렌더 새로 만들어지는 함수라 deps(key) 로 대신한다
  }, [key, tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return [state.key === key ? state : { status: 'loading' }, reload]
}
