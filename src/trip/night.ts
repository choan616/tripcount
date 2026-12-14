// 밤(폰 시계 저녁 7시~아침 6시)이면 <html> 에 night 클래스를 달아 여행 화면 머리를 밤 그림으로 바꾼다 (D-88)

/** 밤으로 치는 시각. 폰 시계(여행지에 가면 폰이 그 시간대로 바뀐다)의 시만 본다 */
export const NIGHT_FROM_HOUR = 19
export const NIGHT_UNTIL_HOUR = 6

export function isNight(now: Date): boolean {
  const h = now.getHours()
  return h >= NIGHT_FROM_HOUR || h < NIGHT_UNTIL_HOUR
}

function apply(): void {
  document.documentElement.classList.toggle('night', isNight(new Date()))
}

/** 앱을 켤 때 한 번 맞추고, 켜 둔 채 7시·6시를 넘기거나 다시 앞으로 가져올 때도 맞춘다 */
export function startNightWatch(): void {
  apply()
  window.setInterval(apply, 60_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') apply()
  })
}
