// 화면 라우팅 — 단계 1은 자리만 잡는다. S1~S10 은 단계 2부터 채운다
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { DB_VERSION, openTripCountDB } from './db/index.ts'

/** 단계 1 확인용 화면. 저장소가 열리는지와 디자인 토큰이 붙는지 눈으로 본다 */
function Placeholder(): React.JSX.Element {
  const [stores, setStores] = useState<readonly string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sw, setSw] = useState<readonly string[]>(['서비스워커 확인 중…'])

  useEffect(() => {
    let alive = true
    openTripCountDB()
      .then((db) => {
        if (alive) setStores([...db.objectStoreNames].sort())
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      alive = false
    }
  }, [])

  // iOS 에는 콘솔이 없어 서비스워커 상태를 화면에 찍는다. 단계 2 에서 설치 확인이 끝나면 지운다
  useEffect(() => {
    let alive = true
    const probe = async (): Promise<string[]> => {
      const lines = [`보안 컨텍스트 ${String(window.isSecureContext)}`]
      if (!('serviceWorker' in navigator)) return [...lines, 'serviceWorker 미지원']
      try {
        const base = import.meta.env.BASE_URL
        const reg = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base })
        const worker = reg.installing ?? reg.waiting ?? reg.active
        lines.push(`등록됨 ${reg.scope}`, `상태 ${worker?.state ?? '없음'}`)
      } catch (e: unknown) {
        lines.push(`등록 실패 — ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`)
      }
      lines.push(`controller ${navigator.serviceWorker.controller === null ? '없음' : '있음'}`)
      try {
        const keys = await caches.keys()
        lines.push(`캐시 ${keys.length === 0 ? '없음' : keys.join(', ')}`)
        const pre = keys.find((k) => k.includes('precache'))
        if (pre !== undefined) lines.push(`프리캐시 ${(await (await caches.open(pre)).keys()).length}개`)
      } catch (e: unknown) {
        lines.push(`캐시 읽기 실패 — ${e instanceof Error ? e.message : String(e)}`)
      }
      return lines
    }
    void probe().then((lines) => {
      if (alive) setSw(lines)
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="theme-osaka" style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <header
        style={{
          background: 'var(--theme-list)',
          // viewport-fit=cover 라 상단을 직접 비켜 줘야 제목이 상태바에 안 가린다
          padding: 'calc(var(--safe-top) + 24px) var(--gutter) 28px',
        }}
      >
        <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>TripCount</h1>
        <p style={{ margin: '4px 0 0', fontSize: 'var(--size-sub)', color: 'var(--accent-ink)', fontWeight: 600 }}>
          단계 1 · 기반
        </p>
        <p className="num" style={{ margin: '20px 0 0', fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
          ₩0
        </p>
      </header>

      <main style={{ padding: 'var(--gutter)', flex: 1 }}>
        {error !== null && (
          <p style={{ background: 'var(--attention)', padding: 12, borderRadius: 'var(--radius)' }}>
            저장소를 열지 못했다 — {error}
          </p>
        )}
        {stores !== null && (
          <>
            <p style={{ margin: 0, color: 'var(--ink-sub)', fontSize: 'var(--size-sub)' }}>
              IndexedDB v{DB_VERSION} · 스토어 {stores.length}개
            </p>
            <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
              {stores.map((name) => (
                <li key={name} style={{ padding: '12px 0', borderTop: '1px solid var(--rule)' }}>
                  {name}
                </li>
              ))}
            </ul>
          </>
        )}

        <section style={{ marginTop: 28 }}>
          <p style={{ margin: 0, color: 'var(--ink-sub)', fontSize: 'var(--size-sub)' }}>서비스워커</p>
          <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', fontSize: 'var(--size-sub)' }}>
            {sw.map((line) => (
              <li key={line} style={{ padding: '8px 0', borderTop: '1px solid var(--rule)', wordBreak: 'break-all' }}>
                {line}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer style={{ padding: `var(--gutter) var(--gutter) calc(var(--gutter) + var(--safe-bottom))` }}>
        <button
          type="button"
          disabled
          style={{
            width: '100%',
            border: 0,
            borderRadius: 'var(--radius)',
            background: 'var(--accent-strong)',
            color: 'var(--on-accent)',
            fontSize: 'var(--size-body)',
            fontWeight: 600,
            opacity: 0.5,
          }}
        >
          새 여행 (단계 2)
        </button>
      </footer>
    </div>
  )
}

export default function App(): React.JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<Placeholder />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
