import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages 프로젝트 페이지라 배포는 choan616.github.io/tripcount/ 서브패스다.
// dev 는 '/' 로 둔다 — /bench/ 같은 보조 페이지 주소가 짧아지고 라우터 basename 과 엇갈리지 않는다.
// 루트 호스팅으로 옮기면 여기 base 와 manifest 의 start_url·scope 세 줄을 고친다 (decisions.md D-02).
const BASE = '/tripcount/'

export default defineConfig(({ command, isPreview }) => {
  const base = command === 'build' || isPreview ? BASE : '/'
  return {
    base,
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
      VitePWA({
        registerType: 'autoUpdate',
        // 등록은 src/pwa/updates.ts 가 virtual:pwa-register 로 한다(열린 앱의 새 버전 확인)
        injectRegister: false,
        includeAssets: ['icons/apple-touch-icon.png'],
        manifest: {
          name: 'TripCount — 여행 가계부',
          short_name: 'TripCount',
          description: '영수증을 찍으면 기록되고, 끝나면 어디에 썼는지 한눈에 보이는 여행 가계부',
          lang: 'ko',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#FFFFFF',
          theme_color: '#FFE4D6',
          icons: [
            { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            // maskable 은 모서리까지 꽉 찬 별도 파일이라야 한다. icon.svg 는 둥근 모서리가
            // 그려져 있어 안드로이드 마스크 아래에서 모서리에 빈 틈이 보인다
            { src: 'icons/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
          // ocr/ — Tesseract 엔진과 언어 데이터(10MB 넘음). 프리캐시에 넣지 않는다.
          // 카메라를 안 쓰는 동안 받게 할 이유가 없고, 아래 런타임 캐시가 첫 사용 때 받는다.
          // 위의 `**/*.{js,...}` 가 .wasm.js 와 worker 를 먼저 집으므로 여기서 빼야 한다
          globIgnores: ['**/ocr/**'],
          navigateFallback: `${BASE}index.html`,
          cleanupOutdatedCaches: true,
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
          ],
        },
        devOptions: { enabled: false }, // dev 서버에는 SW 를 붙이지 않는다
      }),
    ],
  }
})
