// 지출 목록(S5)·결산(S9) 탭 자리 — 단계 4·5 에서 채운다. 탭 막대가 먼저 자리 잡게 둔다
import { TripHeader, useTrip } from './TripShell.tsx'

export default function ComingSoonScreen({ title, stage }: { title: string; stage: string }): React.JSX.Element {
  const { trip } = useTrip()
  return (
    <>
      <div className="hero hero-schedule">
        <TripHeader trip={trip} />
      </div>
      <main className="screen-body">
        <h2 className="day-title">{title}</h2>
        <p className="empty-text">{stage}에서 만들어요.</p>
      </main>
    </>
  )
}
