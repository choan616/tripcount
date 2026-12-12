// 서비스 워커를 등록하고, 열려 있는 앱이 새 버전을 스스로 확인해 알리게 한다
import { registerSW } from 'virtual:pwa-register'
import { CURRENT, fetchDeployedBuild, isOutdated, withTimeout } from './version.ts'

// 브라우저는 페이지를 새로 열 때만 SW 갱신을 확인한다. 홈 화면 앱은 백그라운드에서
// 돌아올 때 새로 열리지 않으므로, 앞으로 돌아올 때와 켜 둔 동안 한 시간마다 직접 확인한다
const CHECK_INTERVAL_MS = 60 * 60 * 1000
// 새로고침을 누른 뒤 새 SW 설치를 기다리는 한도. 넘으면 그냥 다시 연다
const INSTALL_WAIT_MS = 8_000

// 새로고침했는데도 같은 새 버전이 또 보이면 다시 띄우지 않는다(무한 반복 방지).
// sessionStorage 라 앱을 완전히 닫았다 열면 지워지고 다시 확인한다
const RELOADED_FOR_KEY = 'tripcount-reloaded-for'

let updateReady = false
let registration: ServiceWorkerRegistration | undefined
let deployedBuild: string | undefined
const listeners = new Set<() => void>()

function markReady(): void {
  if (updateReady) return
  updateReady = true
  for (const listener of listeners) listener()
}

// SW 이벤트만 믿으면 놓친다: 홈 화면 앱을 새로 열 때 아이폰이 앱 코드가 돌기 전에
// 새 SW 를 이미 설치·활성화해 버리면 'activated' 를 못 듣는다. 그래서 배포된 version.json 의
// 번호와 이 코드의 번호를 직접 비교한다 (D-37)
async function checkVersion(): Promise<void> {
  if (!import.meta.env.PROD) return
  const deployed = await fetchDeployedBuild(import.meta.env.BASE_URL)
  if (deployed === undefined || !isOutdated(CURRENT, deployed)) return
  deployedBuild = deployed.build
  if (readReloadedFor() === deployed.build) return
  markReady()
}

function check(): void {
  if (document.visibilityState !== 'visible' || !navigator.onLine) return
  // 오프라인 전환 직후 등으로 실패해도 다음 확인 때 다시 한다
  registration?.update().catch(() => undefined)
  void checkVersion()
}

export function startUpdateWatch(): void {
  registerSW({
    immediate: true,
    // autoUpdate 라 새 SW 는 바로 활성화된다. 화면에 떠 있는 코드는 옛것이라 새로고침을 권한다.
    // 입력 중인 폼을 날리지 않도록 자동으로 새로고침하지 않는다
    onNeedReload: markReady,
    onRegisteredSW(_swUrl, reg) {
      registration = reg
      // skipWaiting 이 빠졌던 옛 SW 가 새 SW 를 대기에 묶어 둔 경우 — 안내를 띄우고, 누르면 깨운다
      if (reg?.waiting) markReady()
    },
  })
  document.addEventListener('visibilitychange', check)
  window.setInterval(check, CHECK_INTERVAL_MS)
  check()
}

function waitForActivation(worker: ServiceWorker): Promise<void> {
  return new Promise((done) => {
    const onChange = (): void => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', onChange)
        done()
      }
    }
    worker.addEventListener('statechange', onChange)
    onChange()
  })
}

async function waitForNewWorker(): Promise<void> {
  if (registration === undefined) return
  await withTimeout(registration.update(), INSTALL_WAIT_MS)
  const pending = registration.installing ?? registration.waiting
  if (pending === null) return
  // 대기 중인 SW 는 스스로 넘어오지 않으니 깨운다(workbox SW 가 이 메시지를 듣는다)
  if (pending.state === 'installed') pending.postMessage({ type: 'SKIP_WAITING' })
  await waitForActivation(pending)
}

// 새 SW 가 아직 설치 중이면 끝날 때까지 기다렸다 다시 연다. 바로 다시 열면 옛 SW 가
// 옛 화면을 또 돌려줄 수 있다. update() 자체가 안 끝나는 일이 있어 전체를 시간 한도로 묶는다
function readReloadedFor(): string | null {
  try {
    return sessionStorage.getItem(RELOADED_FOR_KEY)
  } catch {
    return null
  }
}

export async function reloadToLatest(): Promise<void> {
  try {
    if (deployedBuild !== undefined) sessionStorage.setItem(RELOADED_FOR_KEY, deployedBuild)
  } catch {
    // 저장소를 못 쓰면 반복 방지만 빠진다
  }
  await withTimeout(waitForNewWorker(), INSTALL_WAIT_MS)
  window.location.reload()
}

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isUpdateReady(): boolean {
  return updateReady
}
