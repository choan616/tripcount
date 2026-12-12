# 맥락 노트

작업 중 내린 결정과 그 이유를 쌓는다. 한 항목은 6줄 안쪽으로 둔다(결정 / 물린 대안 / 확인 방법). 코드 동작은 코드 주석, 바뀐 내용은 커밋 메시지, 남은 일은 `checklist.md`가 맡는다.

## 2026-12-11 · 단계 1 기반과 단계 0 하네스

### base 경로를 dev에서는 '/'로 둔다

GitHub Pages 프로젝트 페이지라 배포는 `/tripcount/` 아래다. yomenai도 같은 처지였고 `base: command === 'build' || isPreview ? '서브패스' : '/'`로 나눴다. dev에서도 서브패스를 쓰면 `/bench/` 같은 보조 페이지 주소가 길어지고 라우터 basename과 엇갈린다. 루트 호스팅으로 바꿀 때 고칠 곳은 `vite.config.ts`의 base와 manifest의 `start_url`·`scope` 세 줄이다.

### IndexedDB는 idb 래퍼, 자체 CRUD 계층은 안 만든다

yomenai는 dexie를 쓰지만 여기서는 `idb`(1.5KB)를 골랐다. 쓰는 기능이 `get`·`put`·`getAllFromIndex`·`transaction`뿐이고, dexie의 쿼리·훅은 쓸 자리가 없다. `openTripCountDB()`가 타입 붙은 `IDBPDatabase<TripCountDB>`를 돌려주고 화면은 그걸 직접 쓴다. 저장 계층 래퍼를 한 겹 더 두면 호출마다 두 군데를 고치게 된다.

### 마이그레이션은 버전별 fallthrough 한 자리

`DB_VERSION` 상수와 `upgrade(db, oldVersion)` 안의 `if (oldVersion < N)` 블록이 같은 파일에 있다. 버전을 올릴 때 상수와 블록을 같이 고치게 되어 한쪽만 올리는 실수가 줄어든다. `src/db/index.test.ts`가 v1 생성과 "구버전 DB를 열면 새 스토어가 생기고 기존 레코드가 남는다"를 고정한다.

### 측정 하네스는 브라우저에서 돈다

node로 만들면 전처리에 canvas가 필요해 `sharp`나 `@napi-rs/canvas`가 붙고, 앱이 실제로 쓰는 canvas 전처리와 코드가 두 벌이 된다. `/bench/`를 vite dev로 띄워 `src/ocr/preprocess.ts`를 그대로 쓰면 측정 대상이 출시 코드와 같아진다. 사진은 `import.meta.glob`으로, 정답은 `truth.csv?raw`로 읽는다.

### 단계 0의 지표는 '합계 문자열이 OCR 텍스트에 있는가'다

파서는 단계 4다. 단계 0에서 재야 하는 것은 전처리·PSM 선택이고, 그 판단에는 OCR이 숫자를 **읽어냈는지**가 충분하다. 정답 합계를 로캘 표기로 바꿔 텍스트에서 찾는다(`8420`·`8,420`·`¥8,420`). 파서 정확도는 단계 4에서 픽스처로 따로 잰다.

### Tesseract 언어 데이터는 프리캐시에 안 넣는다

jpn+kor+eng 묶음이 10MB를 넘는다. yomenai는 `public/ocr/`에 두고 `globIgnores`로 프리캐시에서 빼고 CacheFirst 런타임 캐시로 받았다. 같은 구성을 쓴다. `cacheMethod: 'none'`도 그대로다 — 기본값은 traineddata를 IndexedDB에 쓰는데, 그 DB는 구글 드라이브 백업 대상이라 사전류가 섞이면 안 된다. 실제 traineddata 파일은 단계 4에서 넣는다. 그때까지 bench는 tesseract.js 기본 CDN에서 받는다.

### 코럴을 두 토큰으로 나눈다

`#FF7A59`에 흰 글자는 2.57:1로 WCAG AA(4.5:1)에 못 미친다. 직접 계산해 흰 글자로 4.5:1을 넘기는 지점이 `#CE4729`(4.61:1)였다. 코럴 하나를 그 값으로 교체하면 진행 바·탭 표시까지 어두워져 시안의 인상이 바뀐다. 글자가 얹히는 곳만 `--accent-strong`으로 진하게 하고, 장식에는 `--accent`를 남긴다. 시안 S1도 복숭아 배경 위 작은 텍스트에 이미 진한 코럴 `#B23F22`를 쓰고 있어 같은 계열이다.

### 아이콘은 SVG 하나 + iOS용 PNG 하나

여행지 일러스트는 사용자가 만든다. 앱 아이콘도 교체 대상이라 크기별 PNG 세트를 만들 이유가 없다. manifest에 `sizes: "any"`로 SVG를 걸면 Android Chrome 설치가 되고, iOS만 `apple-touch-icon.png`가 필요하다. PNG는 브라우저 canvas로 한 번 변환해 넣었고 생성 스크립트는 저장소에 두지 않았다. 다시 만들 때는 `public/icons/icon.svg`를 canvas에 그려 180×180 PNG로 내보내면 된다.

### Tesseract 자산은 단계 0 동안 CDN 에서 받는다

bench 는 tesseract.js 를 npm 모듈로 import 해 엔진·언어 데이터를 기본 CDN 에서 받는다. yomenai 는 `public/ocr/` 에 정적 자산을 두고 주입한 `<script type="module">` 안에서 동적 import 하는데(소스에서 `public/` 을 import 하면 vite dev 가 500 을 낸다), 그 구성은 단계 4 에서 옮긴다. 측정은 Wi-Fi 에서 한 번 돌리는 일이라 CDN 으로 충분하다. `bench/bench.ts` 에 shortcut 주석으로 적어 뒀다.

### 하네스를 사진 없이 끝까지 돌려 확인했다 (2026-12-11)

영수증 20장이 오기 전에 측정 경로가 도는지 봤다. 브라우저에서 영수증을 캔버스에 그려 `preprocess` → `setParameters` → `recognize` → 채점을 8개 조합으로 돌렸고, 합계 `1275` 를 전부 찾았다(신뢰도 73~79). 그 과정에서 날짜 적중이 전부 ×로 나왔는데, `2026-10-02` 가 숫자 토큰으로 `2026`·`10`·`02` 로 쪼개져 `20261002` 와 영영 안 맞는 버그였다. 채점을 `bench/score.ts` 로 떼어 테스트로 고정했다.

### 실기기 테스트는 Pages 배포로 한다

홈 화면 설치와 서비스워커는 보안 컨텍스트라야 동작한다. localhost 는 되지만 폰에서 닿지 않고, LAN IP 는 보안 컨텍스트가 아니다. 터널(ngrok)이나 자체 서명 인증서 대신 Pages 를 쓴다 — 저장소가 이미 public 이고 `base` 도 `/tripcount/` 로 맞춰져 있어 워크플로 하나면 끝난다. 배포 주소는 `https://choan616.github.io/tripcount/` 다.

maskable 아이콘은 `icon.svg` 와 따로 둔다. `icon.svg` 에는 `rx="116"` 둥근 모서리가 그려져 있어 안드로이드가 자기 마스크를 덧씌우면 모서리에 빈 틈이 보인다. `icon-maskable.svg` 는 배경을 모서리까지 채우고 그림을 가운데 80% 안에 둔다. 실기기 설치 확인에서 바로 드러날 자리라 테스트 전에 고쳤다.

### 상단 안전 영역은 토큰으로 잡는다

실기기에서 헤더 제목이 상태바 밑으로 들어갔다. `index.html` 이 `viewport-fit=cover` 라 iOS 는 상단까지 내용을 밀어 넣는데, 헤더가 `padding-top: 52px` 로 고정돼 있어 노치 높이를 못 따라갔다. `--safe-bottom` 만 있고 상단 토큰이 없었던 게 원인이다. `--safe-top: env(safe-area-inset-top, 0px)` 을 더하고 헤더를 `calc(var(--safe-top) + 24px)` 로 바꿨다. 단계 2 부터 모든 화면이 같은 값을 쓴다.

### 단계 1 완료 — iOS 실기기 확인 결과

오프라인 열기가 처음엔 실패했다. 원인은 캐시가 채워지기 전에 망을 끊은 것이다. 서비스워커는 첫 방문에 설치만 되고 아직 페이지를 넘겨받지 못한 상태(`controller 없음`, 캐시 0)라, 그때 끊으면 Safari 가 네트워크 오류를 낸다. 온라인으로 한 번 더 연 뒤 끊으니 정상으로 열렸다.

진단은 화면에 찍어서 했다. iOS 에는 콘솔이 없어 등록 상태·에러·캐시 개수를 자리 화면에 띄웠고, 확인이 끝나 지웠다. 같은 상황이 또 오면 이 방법을 다시 쓴다. 주의할 점 하나 — `choan616.github.io` 에 yomenai 가 함께 올라가 있어 `caches.keys()` 에 다른 앱의 프리캐시가 섞여 나온다. 개수를 읽을 때 이름으로 걸러야 한다.

내장 브라우저 창에서는 서비스워커 등록이 끝내 실패했는데 iOS 에서는 정상이었다. 창의 제약이다. PWA 동작 확인은 실기기로만 판단한다.

## 2026-12-12 · 단계 2 들어가기 전 정리 (클라우드 세션)

사용자 PC 의 Claude Code 사용량을 아끼려고 claude.ai 쪽 클라우드 세션에서 진행했다. 결과는 브랜치 `claude/tripcount-step2-prep` 에만 올렸고 main(=Pages 배포)은 건드리지 않았다. 로컬에서 이어 받을 때는 그 브랜치를 pull 해 검토한 뒤 합친다.

### 새로고침 필요는 모듈 상태로 둔다

`blocking()` 이 연결을 닫으면 `reloadRequired` 를 켜고, 이후 `openTripCountDB()` 는 `ReloadRequiredError` 로 거부한다. 다시 열면 옛 `DB_VERSION` 으로 열려 VersionError 가 나기 때문이다. 이벤트 구독 대신 `isReloadRequired()` 만 냈다 — 화면이 DB 를 쓸 때마다 열기를 부르므로 그 자리에서 잡힌다. 다른 탭의 DB 삭제(`blockedVersion === null`)는 같은 버전으로 다시 열 수 있어 표시하지 않는다.

### 마이그레이션은 배열, 항목은 타입 없는 DB 를 받는다

D-05 가 적은 `migrations` 배열이 코드에는 없어서 맞췄다. `DB_VERSION = migrations.length`. 항목이 `IDBPDatabase<TripCountDB>` 를 받으면 v2 에서 인덱스를 뺄 때 v1 항목의 `createIndex('by-trip')` 가 타입 오류가 난다. 옛 항목은 옛 스키마를 그리므로 타입 없는 `IDBPDatabase` 를 받게 했다. `runMigrations` 를 내보내 테스트가 블록을 덧붙여 올려 본다.

### 인덱스 정리는 v1 수정이 아니라 v2 로 했다

아직 데이터가 없으니 v1 블록을 고치는 게 더 간단했지만, 사용자의 iPhone 에 v1 DB 가 이미 깔려 있다. v1 을 고치면 그 기기는 옛 인덱스를 영영 들고 간다. 새 설치는 v1 에서 만들고 v2 에서 지우는 낭비가 있지만 한 번뿐이다. 여행 하나 전부를 고르는 범위는 `tripRange(tripId)` 로 묶었다.

### --info 는 토큰을 나누지 않고 값만 내렸다

D-03 처럼 장식용/글자용으로 나눌 수도 있었지만, `#2D7DD2`(4.22:1) → `#2B78CA`(4.52:1) 차이가 눈에 거의 안 띈다. 같은 색상·채도에서 밝기만 내려 처음 4.5:1 을 넘는 값이다. `--cat-flight` 는 글자에 안 쓰여 원래 값으로 둔다. `tests/contrast.test.ts` 가 수치를 고정한다.

### 시작 파일 크기 한도는 비워 뒀다

CLAUDE.md 는 저장소에 없어(로컬 전용) §7 의 대상 파일과 한도를 몰랐다. 추측으로 한도를 박으면 틀린 기준으로 테스트가 깨진다. `[x]` 가드와 대비 테스트만 먼저 넣었다.
