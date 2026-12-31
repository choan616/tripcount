// 화면 라우팅 — S1 여행 목록, S2 여행 만들기·편집, 여행 안 탭(S3 일정·S4 일정 편집·찜한 장소, S5 지출 목록·면세 확인 목록·S6 지출 입력·S7 영수증 확인, S9 결산·정산, 준비물), S10 설정
import { useLayoutEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ChecklistScreen from './screens/ChecklistScreen.tsx'
import ExpenseFormScreen from './screens/ExpenseFormScreen.tsx'
import ExpenseListScreen from './screens/ExpenseListScreen.tsx'
import ReceiptReviewScreen from './screens/ReceiptReviewScreen.tsx'
import PlacesScreen from './screens/PlacesScreen.tsx'
import ScheduleFormScreen, { PlaceFormScreen } from './screens/ScheduleFormScreen.tsx'
import ScheduleImportScreen from './screens/ScheduleImportScreen.tsx'
import ScheduleScreen from './screens/ScheduleScreen.tsx'
import SettingsScreen from './screens/SettingsScreen.tsx'
import SummaryScreen from './screens/SummaryScreen.tsx'
import TaxFreeScreen from './screens/TaxFreeScreen.tsx'
import TripFormScreen from './screens/TripFormScreen.tsx'
import TripListScreen from './screens/TripListScreen.tsx'
import TripShell from './screens/TripShell.tsx'

// 스크롤은 화면마다가 아니라 #root 하나가 한다(global.css, D-38). 화면이 바뀌어도 앞 화면의 스크롤 위치가 남아
// 새 화면 머리가 위로 밀려 올라가고, 아이폰 홈 화면 앱에서는 제목이 맨 위 흐림 띠(D-51)에 걸렸다. 주소가 바뀌면 맨 위로 (D-68)
function useScrollTopOnNavigate(): void {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    const root = document.getElementById('root')
    if (root !== null) root.scrollTop = 0
  }, [pathname])
}

export default function App(): React.JSX.Element {
  useScrollTopOnNavigate()
  return (
    <Routes>
      <Route path="/" element={<TripListScreen />} />
      <Route path="/trips/new" element={<TripFormScreen />} />
      <Route path="/trips/:tripId/edit" element={<TripFormScreen />} />
      <Route path="/trips/:tripId" element={<TripShell />}>
        <Route index element={<Navigate to="schedule" replace />} />
        <Route path="schedule" element={<ScheduleScreen />} />
        <Route path="schedule/new" element={<ScheduleFormScreen />} />
        <Route path="schedule/import" element={<ScheduleImportScreen />} />
        <Route path="schedule/places" element={<PlacesScreen />} />
        <Route path="schedule/places/new" element={<PlaceFormScreen />} />
        <Route path="schedule/places/:placeId" element={<PlaceFormScreen />} />
        <Route path="schedule/:itemId" element={<ScheduleFormScreen />} />
        <Route path="expenses" element={<ExpenseListScreen />} />
        <Route path="expenses/new" element={<ExpenseFormScreen />} />
        <Route path="expenses/tax-free" element={<TaxFreeScreen />} />
        <Route path="expenses/:expenseId" element={<ExpenseFormScreen />} />
        <Route path="receipts" element={<ReceiptReviewScreen />} />
        <Route path="summary" element={<SummaryScreen />} />
        <Route path="checklist" element={<ChecklistScreen />} />
      </Route>
      <Route path="/settings" element={<SettingsScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
