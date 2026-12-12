// 화면 라우팅 — S1 여행 목록, S2 여행 만들기·편집, 여행 안 탭(S3 일정·S4 일정 편집, 지출·결산 자리), S10 설정
import { Navigate, Route, Routes } from 'react-router-dom'
import ComingSoonScreen from './screens/ComingSoonScreen.tsx'
import ScheduleFormScreen from './screens/ScheduleFormScreen.tsx'
import ScheduleScreen from './screens/ScheduleScreen.tsx'
import SettingsScreen from './screens/SettingsScreen.tsx'
import TripFormScreen from './screens/TripFormScreen.tsx'
import TripListScreen from './screens/TripListScreen.tsx'
import TripShell from './screens/TripShell.tsx'

export default function App(): React.JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<TripListScreen />} />
      <Route path="/trips/new" element={<TripFormScreen />} />
      <Route path="/trips/:tripId/edit" element={<TripFormScreen />} />
      <Route path="/trips/:tripId" element={<TripShell />}>
        <Route index element={<Navigate to="schedule" replace />} />
        <Route path="schedule" element={<ScheduleScreen />} />
        <Route path="schedule/new" element={<ScheduleFormScreen />} />
        <Route path="schedule/:itemId" element={<ScheduleFormScreen />} />
        <Route path="expenses" element={<ComingSoonScreen title="지출" stage="지출 기록은 단계 3" />} />
        <Route path="summary" element={<ComingSoonScreen title="결산" stage="결산과 동행자 정산은 단계 5" />} />
      </Route>
      <Route path="/settings" element={<SettingsScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
