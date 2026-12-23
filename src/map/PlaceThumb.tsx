// 찜한 장소 줄 앞 작은 지도(D-144). 담아 둔 그림이 있으면 바로, 없으면 빈 상자를 보이다 그려지면 바꾼다. 위치가 없는 장소는 빈 상자뿐이다
import { useEffect, useState } from 'react'
import { cachedThumb, requestThumb } from './thumbs.ts'

export function PlaceThumb({ lat, lng }: { lat: number | undefined; lng: number | undefined }): React.JSX.Element {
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
  return (
    <span className={`place-thumb${has ? '' : ' is-empty'}`} aria-hidden="true">
      {url !== null && <img src={url} alt="" />}
      {has && <span className="place-thumb-pin" />}
    </span>
  )
}
