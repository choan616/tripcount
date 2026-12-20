import { createReadStream, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages 프로젝트 페이지라 배포는 choan616.github.io/tripcount/ 서브패스다.
// dev 는 '/' 로 둔다 — /bench/ 같은 보조 페이지 주소가 짧아지고 라우터 basename 과 엇갈리지 않는다.
// 루트 호스팅으로 옮기면 여기 base 와 manifest 의 start_url·scope 세 줄을 고친다 (decisions.md D-02).
const BASE = '/tripcount/'

// Tesseract 엔진(워커 + LSTM 전용 wasm 코어 셋)을 node_modules 에서 그대로 꺼내 `ocr/` 로 내보낸다 (D-10·D-30).
// 저장소에 사본을 두지 않아 패키지를 올리면 같이 따라간다. 언어 데이터는 npm 패키지에 없어 CDN 에서 받는다
const OCR_ASSETS: Record<string, string> = {
  'worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
}

function ocrAssets(): Plugin {
  return {
    name: 'tripcount-ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = /\/ocr\/([\w.-]+)$/.exec(req.url?.split('?')[0] ?? '')?.[1]
        const file = name === undefined ? undefined : OCR_ASSETS[name]
        if (file === undefined) return next()
        res.setHeader('Content-Type', 'text/javascript')
        createReadStream(resolve(import.meta.dirname, file)).pipe(res)
      })
    },
    generateBundle() {
      for (const [name, file] of Object.entries(OCR_ASSETS)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(resolve(import.meta.dirname, file)) })
      }
    },
  }
}

// 배포마다 바뀌는 빌드 번호. 앱 코드에 __BUILD_ID__ 로 박고, 같은 값을 version.json 으로도 내보낸다.
// 열린 앱이 version.json 을 받아 자기 번호와 다르면 새 버전 안내를 띄운다 (D-37)
const BUILD_ID = (process.env.GITHUB_SHA ?? '').slice(0, 12) || new Date().toISOString()
// 빌드 시각. 받은 version.json 이 이 코드보다 늦게 빌드됐을 때만 새 버전으로 본다
// (CDN 이 옛 version.json 을 줘도 안내가 뜨지 않게)
const BUILD_TIME = new Date().toISOString()

function buildVersion(): Plugin {
  return {
    name: 'tripcount-build-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID, time: BUILD_TIME }) })
    },
  }
}

export default defineConfig(({ command, isPreview }) => {
  const base = command === 'build' || isPreview ? BASE : '/'
  return {
    base,
    define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __BUILD_TIME__: JSON.stringify(BUILD_TIME) },
    build: {
      // bench/ 는 단계 0 측정용이라 배포 산출물에 넣지 않는다. dev 서버에서만 연다
      rollupOptions: { input: { app: resolve(import.meta.dirname, 'index.html') } },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'bench/**/*.test.ts', 'tests/**/*.test.ts'],
    },
    plugins: [
      react(),
      ocrAssets(),
      buildVersion(),
      VitePWA({
        registerType: 'autoUpdate',
        // 등록은 src/pwa/updates.ts 가 virtual:pwa-register 로 한다(열린 앱의 새 버전 확인)
        injectRegister: false,
        includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.ico'],
        manifest: {
          name: '트립샐러드 — 여행 가계부',
          short_name: '트립샐러드',
          description: '영수증을 찍으면 기록되고, 끝나면 어디에 썼는지 한눈에 보이는 여행 가계부',
          lang: 'ko',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          orientation: 'portrait',
          // 안드로이드는 이 색과 아이콘·이름으로 시작 화면을 만든다. 아이폰 시작 화면(D-70)과 같은 모래색
          background_color: '#F1F2EE',
          theme_color: '#F1F2EE',
          icons: [
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            // maskable 은 모서리까지 꽉 찬 별도 파일이라야 한다. icon.svg 는 둥근 모서리가
            // 그려져 있어 안드로이드 마스크 아래에서 모서리에 빈 틈이 보인다
            { src: 'icons/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
          ],
        },
        workbox: {
          // version.json 은 .json 이라 여기 안 잡힌다. 프리캐시에 넣으면 옛 SW 가 옛 번호를 돌려줘 안내가 안 뜬다
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,webp}'],
          // ocr/ — Tesseract 엔진과 언어 데이터(10MB 넘음). 프리캐시에 넣지 않는다.
          // 카메라를 안 쓰는 동안 받게 할 이유가 없고, 아래 런타임 캐시가 첫 사용 때 받는다.
          // 위의 `**/*.{js,...}` 가 .wasm.js 와 worker 를 먼저 집으므로 여기서 빼야 한다
          // icons/splash/ — 아이폰 시작 화면 그림 13장(약 660kB). 홈 화면에 넣을 때 기기가 제 크기 한 장만 받으므로 미리 받지 않는다 (D-70)
          globIgnores: ['**/ocr/**', '**/icons/splash/**'],
          navigateFallback: `${BASE}index.html`,
          cleanupOutdatedCaches: true,
          // injectRegister: false 로 두면 플러그인이 autoUpdate 라도 skipWaiting 을 켜 주지 않는다.
          // 빠지면 새 SW 가 '대기'에 머물러 앱을 완전히 닫기 전까지 새 버전이 안 뜬다 (D-39)
          skipWaiting: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              // 내용이 바뀌지 않는 고정 자산이라 CacheFirst 다 (yomenai 와 같은 구성)
              urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'tripcount-ocr-v1',
                expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // 언어 데이터(jpn·kor·eng 4.0.0_best_int). 판이 고정된 주소라 CacheFirst 다 (D-30)
              urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@tesseract.js-data/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'tripcount-ocr-lang-v1',
                expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // 환율은 하루 1회만 받는다. 오프라인에서는 마지막 값을 쓴다 (F-12)
              urlPattern: ({ url }) => url.hostname.endsWith('exchangerate-api.com'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'tripcount-rates-v1',
                networkTimeoutSeconds: 5,
                expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              // 지도 스타일·타일 목록은 바뀔 수 있어 저장본을 먼저 쓰고 뒤에서 새로 받는다 (v1-2, D-54)
              urlPattern: ({ url }) =>
                url.hostname === 'tiles.openfreemap.org' && (url.pathname.startsWith('/styles/') || /^\/planet\/?$/.test(url.pathname)),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'tripcount-map-style-v1',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              // 타일·글꼴·아이콘은 날짜 붙은 주소라 한 번 받은 것을 다시 쓴다. 본 곳만 남고 오래된 것부터 지운다 (v1-2)
              urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
              handler: 'CacheFirst',
              options: {
                cacheName: 'tripcount-map-tiles-v1',
                expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
        devOptions: { enabled: false }, // dev 서버에는 SW 를 붙이지 않는다
      }),
    ],
  }
})
