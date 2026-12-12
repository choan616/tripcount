// 화면 라우팅 — S1 여행 목록, S2 여행 만들기·편집, 여행 안 탭(S3 일정·S4 일정 편집, S6 지출 입력, 지출 목록·결산 자리), S10 설정
import { Navigate, Route, Routes } from 'react-router-dom'
import ComingSoonScreen from './screens/ComingSoonScreen.tsx'
import ExpenseFormScreen from './screens/ExpenseFormScreen.tsx'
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
        <Route path="expenses" element={<ComingSoonScreen title="지출" stage="분류·일정·날짜로 묶어 보는 지출 목록은 단계 4" />} />
        <Route path="expenses/new" element={<ExpenseFormScreen />} />
        <Route path="expenses/:expenseId" element={<ExpenseFormScreen />} />
        <Route path="summary" element={<ComingSoonScreen title="결산" stage="결산과 동행자 정산은 단계 5" />} />
      </Route>
      <Route path="/settings" element={<SettingsScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
