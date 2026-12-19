// 앱 진입점 — React 루트를 붙이고 전역 스타일과 라우터를 건다
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { hideSplash } from './pwa/splash.ts'
import { startUpdateWatch } from './pwa/updates.ts'
import { startNightWatch } from './trip/night.ts'
import { applyTheme, loadTheme } from './ui/appTheme.ts'
import ConfirmHost from './ui/ConfirmHost.tsx'
import Toaster from './ui/Toaster.tsx'
import UpdateBanner from './ui/UpdateBanner.tsx'
import './styles/global.css'
import './styles/screens.css'

const root = document.getElementById('root')
if (root === null) throw new Error('#root 요소가 없다')

applyTheme(loadTheme())
startUpdateWatch()
startNightWatch()

createRoot(root).render(
  <StrictMode>
    {/* 배포가 /tripcount/ 서브패스라 basename 을 base 에서 가져온다 (vite.config.ts) */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
      <UpdateBanner />
      <Toaster />
      <ConfirmHost />
    </BrowserRouter>
  </StrictMode>,
)

hideSplash()
