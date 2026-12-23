// 찜한 장소 줄 앞 작은 지도(D-144). 담아 둔 그림이 있으면 바로, 없으면 빈 상자를 보이다 그려지면 바꾼다. 위치가 없는 장소는 빈 상자뿐이다.
// onOpen 을 주면 위치 있는 지도는 눌러서 큰 지도를 여는 버튼이다(D-146)
import { useEffect, useState } from 'react'
import { cachedThumb, requestThumb } from './thumbs.ts'

export function PlaceThumb({ lat, lng, onOpen, label = '' }: { lat: number | undefined; lng: number | undefined; onOpen?: (() => void) | undefined; label?: string }): React.JSX.Element {
  const has = lat !== undefined && lng !== undefined
  const [url, setUrl] = useState<string | null>(() => (has ? cachedThumb(lat, lng) : null))
  useEffect(() => {
    if (!has) {
      setUrl(null)
      return
    }
    let live = true
    setUrl(cachedThumb(lat, lng))
    void requestThumb(lat, lng).then((u) => {
      if (live && u !== null) setUrl(u)
    })
    return () => {
      live = false
    }
  }, [has, lat, lng])
  const inner = (
    <>
      {url !== null && <img src={url} alt="" />}
      {has && <span className="place-thumb-pin" />}
    </>
  )
  if (has && onOpen !== undefined) {
    return (
      <button type="button" className="place-thumb" onClick={onOpen} aria-label={`${label} 지도 크게 보기`}>
        {inner}
      </button>
    )
  }
  return (
    <span className={`place-thumb${has ? '' : ' is-empty'}`} aria-hidden="true">
      {inner}
    </span>
  )
}
