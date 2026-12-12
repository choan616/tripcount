// 뒤로 가기 — 앱 안에서 온 길이 있으면 그대로 되돌아가고, 주소로 바로 들어왔으면 fallback 으로 간다
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

export function useBack(fallback: string): () => void {
  const navigate = useNavigate()
  return useCallback(() => {
    // react-router 가 history.state.idx 에 앱 안에서 쌓인 순번을 둔다. 0 이면 첫 화면이다
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, fallback])
}
