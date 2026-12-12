# 결정 기록

한 줄씩 쌓는다. 바뀐 결정은 지우지 않고 `[superseded → …]`로 표시한다. 결정을 바꾸는 커밋에서 같이 고친다.

| # | 결정 | 상태 | 물린 대안 |
| --- | --- | --- | --- |
| D-01 | 저장소는 `choan616/tripcount`(public), 작업 폴더는 `E:\GIT_choan\tripcount` | [valid] | yomenai 모노레포에 넣기 |
| D-02 | 배포는 GitHub Pages 프로젝트 페이지. build·preview만 `base: '/tripcount/'`, dev는 `'/'` | [valid] | 루트 호스팅, Cloudflare Pages |
| D-03 | 코럴은 두 토큰으로 나눈다. 흰 글자가 얹히는 곳은 `--accent-strong: #CE4729`(4.61:1), 글자 없는 장식은 `--accent: #FF7A59` | [valid] | 코럴 하나를 진하게 교체, 버튼 글자를 ink로 |
| D-04 | IndexedDB는 `idb` 래퍼로 쓰고 자체 CRUD 래퍼를 만들지 않는다 | [valid] | dexie(yomenai와 같게), 생 IndexedDB API |
| D-05 | 스키마 변경은 `upgrade` 안의 버전별 fallthrough로 처리한다. `DB_VERSION`과 `migrations` 배열이 한 자리에 있다 | [valid] | 버전마다 별도 모듈 |
| D-06 | 단계 0 측정 하네스는 브라우저에서 돈다(`/bench/`). node + sharp로 따로 만들지 않는다 | [valid] | node 스크립트 + sharp/@napi-rs/canvas |
| D-07 | 전처리 코드는 `src/ocr/preprocess.ts` 한 곳에 두고 bench와 앱이 같이 쓴다 | [valid] | bench 전용 구현 |
| D-08 | 로캘 팩은 `src/ocr/locale/schema.json`(JSON Schema draft-07)으로 검증한다. 검증은 ajv | [valid] | 손으로 쓴 검증 함수 |
| D-09 | 금액은 통화 최소 단위 정수. 지수는 `src/money.ts`의 표에서 읽고 모르는 통화는 2로 본다 | [valid] | 소수점 실수 저장 |
| D-10 | Tesseract 자산은 `public/ocr/`에 두고 SW 런타임 캐시(CacheFirst)로 받는다. 프리캐시에 넣지 않는다 | [superseded by D-30] | 프리캐시 포함, IndexedDB 캐시(`cacheMethod` 기본값) |
| D-11 | 홈 화면 아이콘은 SVG 둘(any·maskable) + iOS용 PNG 하나. 생성 스크립트를 저장소에 두지 않는다 | [valid] | 크기별 PNG 세트, 빌드 시 생성, any 하나를 maskable 로 겸용 |
| D-12 | 원격·실기기 테스트는 GitHub Pages 배포로 한다. 터널이나 로컬 인증서를 쓰지 않는다 | [valid] | ngrok 터널, LAN + 자체 서명 인증서 |
| D-13 | 다른 탭이 DB 를 올리면 `reloadRequired` 를 켜고 이후 열기를 `ReloadRequiredError` 로 거부한다. 새로고침으로만 푼다 | [valid] | 조용히 닫고 다시 열기(VersionError), 이벤트 구독 API |
| D-14 | DB v2 에서 `expenses.by-trip`·`scheduleItems.by-trip` 을 지운다. 여행 하나 전부는 복합 인덱스 + `tripRange()` | [valid] | v1 블록 수정, 단일 인덱스 유지 |
| D-15 | `--info` 는 `#2B78CA`(흰 바탕 4.52:1) 하나로 둔다 | [valid] | D-03 처럼 장식용·글자용 두 토큰 |
| D-16 | 통화 소수 자릿수는 `src/money.ts` 의 통화 코드 표(ISO 4217 에서 2 가 아닌 것만)로 정한다. 로캘 팩 자릿수는 금액 표시에 쓰지 않는다 | [valid] | 로캘 팩 `number.decimalDigits`, `Intl.NumberFormat` 의 CLDR 자릿수 |
| D-17 | 기본 분류는 `src/data/categories.json` 에 두고 분류를 읽을 때마다 빠진 것만 채운다. 마이그레이션에 넣지 않는다 | [valid] | DB v3 마이그레이션으로 넣기 |
| D-18 | 기본 분류는 지우거나 이름을 바꿀 수 없고 순서만 바꾼다. 사용자 분류는 쓰는 지출이 있으면 지울 수 없다 | [valid] | 기본 분류 숨기기, 지울 때 '기타'로 옮기기 |
| D-19 | 구글 지도 경로 링크는 5곳(경유지 3)씩 끊고 앞 링크의 도착지를 다음 출발지로 쓴다. 이동 수단은 지정하지 않는다 | [valid] | 데스크톱 기준 11곳, travelmode=transit 고정 |
| D-20 | 여행 날짜를 줄여 기간 밖으로 밀린 일정은 지우지 않고 S3 '기간 밖' 칩에 모은다 | [valid] | 날짜를 바꿀 때 같이 지우기, 날짜 변경 막기 |
| D-21 | 열린 앱은 앞으로 돌아올 때와 한 시간마다 SW 갱신을 확인하고, 새 버전이 활성화되면 위쪽 안내에서 사용자가 새로고침한다 | [valid] | 자동 새로고침(입력 중인 폼이 날아감), 확인 없이 다음 실행까지 기다리기 |
| D-22 | 기본 환율 공급원은 키 없는 Frankfurter v2(`api.frankfurter.dev/v2/rates`). 지출한 날짜의 값을 받고, 받은 값은 `exchangeRates` 에 그날로 캐시한다. 못 받으면 가장 가까운 이전 캐시(없으면 이후)를 '예전 환율'로 보여 주고, 그것도 없으면 직접 입력 | [valid] | open.er-api.com(날짜 조회 없음, 출처 표기 필수), 키 필수 공급원 |
| D-23 | ExchangeRate-API 키는 빌드 환경 변수 `VITE_EXCHANGERATE_API_KEY` 에서만 읽고, 키가 있을 때 오늘·미래 날짜에만 쓴다. 코드에 넣지 않고 화면·로그에 찍지 않는다. 배포 사이트에 넣을지는 사용자가 정한다 | [valid] | 키를 저장소에 넣기, 서버 프록시(정적 호스팅이라 없음) |
| D-24 | 외화 현금은 환율이 있으면 원화를 계산해 환율과 함께 남기고, 없으면 원화 미확정. 외화 카드는 환율을 쓰지 않고 명세서 원화를 사용자가 적을 때까지 원화 미확정 | [valid] | 카드도 그날 환율로 추정해 확정 처리 |
| D-25 | S3 날짜 헤더 합계는 확정 원화 합계에 미확정 금액을 통화별로 덧붙인다. 일정 카드는 지출 통화가 하나면 그 통화로, 섞이면 같은 방식으로 보인다 | [valid] | 미확정을 그날 환율로 추정해 더하기, 현지 통화만 보이기 |
| D-26 | 영수증 OCR 기본값은 흑백 + 대비 늘리기(2~98 백분위), PSM 6(한 블록). Otsu 이진화와 기울기 보정은 기본에서 끈다. 단계 0 표본 12장 기준 | [valid] | raw · psm6(합계 동률), Otsu·기울기 보정 켜기(합계 하나씩 적음, 기울기 추정이 ±8° 끝에 붙음), PSM 4(빈 결과 2장) |
| D-27 | 영역 지정 재인식(F-24)의 금액 필드는 PSM 7 + `tessedit_char_whitelist` + eng 모델만 쓴다. 문자 제한은 LSTM 에서 듣는다 | [valid] | 로캘 모델 + 제한(jpn 이 숫자를 가나로 읽어 제한이 지운다), 제한 없이 읽고 후처리 |
| D-28 | 로캘 팩에서 `number.decimalDigits` 를 뺀다. 파서도 소수 자릿수를 통화 코드 표(`src/money.ts`)에서 읽는다. 팩에 `tenderKeywords`(받은 돈)·`changeKeywords`(거스름돈)를 더해 계산 검증에 쓴다. 팩이 없는 나라는 팩 전부의 키워드를 합친 공통 팩 | [valid] | 팩 자릿수를 파싱 힌트로 남기기, 받은 돈·거스름돈을 `excludeKeywords` 에 섞기 |
| D-29 | 실제 영수증에서 나온 자료(사진·OCR 텍스트·정답표·그것으로 만든 픽스처)는 커밋하지 않고 `/mnt/project-files` 와 로컬에만 둔다. 저장소에는 맞힌 건수·비율 같은 요약 수치와 이어서 작업할 코드만 올린다. 파서 단위 테스트는 지어낸 영수증 텍스트로 쓴다(choan 2026-12-12) | [valid] | 가린(redacted) 픽스처 커밋, 원본 OCR 텍스트 픽스처 커밋 |
| D-30 | Tesseract 워커·코어(lstm wasm 3종)는 `public/` 에 복사하지 않고 vite 플러그인이 `node_modules` 에서 `/ocr/` 로 내보낸다(dev 는 미들웨어). 언어 데이터는 jsdelivr 의 `@tesseract.js-data/*/4.0.0_best_int` 를 받는다. 둘 다 SW 런타임 캐시(CacheFirst, 프리캐시 제외)라 처음 한 번 온라인에서 읽으면 다음부터 오프라인으로 읽는다. 언어 데이터를 저장소에 둘지는 choan 이 정한다 | [valid] | 자산을 `public/ocr/` 에 커밋(버전 올릴 때 손으로 다시 복사), 언어 데이터 자체 호스팅(수 MB 바이너리 커밋 또는 새 패키지) |
| D-31 | S7 일괄 대기열은 메모리에만 둔다. 새로고침하면 아직 저장 안 한 카드는 사라진다. '모두 저장'은 금액이 있는 카드만 저장하고 수기 입력 카드(금액 없음)는 화면에 남긴다. 확인 안 한 카드는 `needsReview` 로 저장하고 S6 에서 저장하면 풀린다 | [valid] | IndexedDB 에 임시 대기열 저장, 금액 없는 카드도 0원으로 저장 |
| D-32 | S7 의 영역 지정(F-24)은 카드의 '영역 지정' 버튼과 사진 누르기로 연다(길게 누르기 아님). S8 은 모서리 끌기 대신 다시 긋기로 고친다 | [valid] | 필드 길게 누르기, 모서리 손잡이 |
| D-33 | S9 분류별은 도넛 대신 시안대로 가로 비율 막대 + 목록으로 그린다. 차트 라이브러리를 쓰지 않고 HTML/CSS 로 그린다 | [valid] | PRD F-14 의 도넛, Chart.js 같은 차트 라이브러리(PRD 기술 표) |
| D-34 | 결산 차트와 정산은 원화가 정해진 지출만 셈한다. 미확정 지출은 건수를 배너로 알리고 S5 로 보낸다. 일자별 막대는 단계 '여행 중' 지출만 넣는다 | [valid] | 미확정을 그날 환율로 추정해 넣기, 미확정분을 통화별로 따로 정산 |
| D-35 | 한 지출의 몫은 최소 단위 정수로 나누고 나머지는 나눌 사람을 여행 동행자 순서로 세워 앞사람부터 1씩 더 진다. 송금 목록은 차액이 0 이 아닌 사람이 12명 이하면 합이 0 인 묶음이 가장 많은 나누기를 찾아 정확한 최소 횟수로, 넘으면 큰 금액끼리 잇는다 | [valid] | 낸 사람이 나머지를 지기, 반올림으로 합이 1원 어긋나는 것 허용, 늘 큰 금액끼리만 잇기(최소가 아닐 수 있음) |
| D-36 | 정산은 두 단계로 끈다. 여행마다 '동행자끼리 정산하기'(기본 켜짐)를 끄면 S9 [정산] 탭과 S6 낸 사람·나눌 사람이 숨는다. 켠 여행에서는 지출마다 '정산에서 빼기'를 고를 수 있고, 뺀 지출은 결산 합계에는 남고 정산 차액·송금에서만 빠지며 S9 정산에 건수로 알린다 | [valid] | 정산 탭을 늘 보여 주기, 분류(예: 항공권)별로 정산 제외하기, 사람마다 다른 비율로 나누기 |
| D-37 | 새 버전 안내는 SW 이벤트에 더해 version.json 비교로 띄운다. 빌드마다 커밋 해시(로컬은 시각)를 코드와 version.json 에 같이 박고, 앱이 열릴 때·앞으로 올 때·한 시간마다 version.json 을 캐시 없이 받아 다르면 띠를 띄운다. version.json 은 프리캐시하지 않는다. [새로고침]은 새 SW 설치를 최대 10초 기다린 뒤 다시 연다 | [valid] | SW 'activated' 이벤트만 믿기(새로 열 때 놓침), 당겨서 새로고침(choan 보류), 새 버전이면 자동 새로고침(입력 중인 폼이 날아감) |
| D-38 | 문서(html·body)는 스크롤하지 않고 #root 를 스크롤 상자로 쓴다(overflow-y auto, overscroll-behavior contain). 아래에 붙은 탭 막대·저장 버튼(sticky)과 + 버튼(fixed)은 그대로 두고, + 버튼이 뜨는 여행 화면은 본문 아래 여백을 88px 로 늘린다 | [valid] | 화면마다 본문만 스크롤(위 테마 영역이 고정돼 화면을 차지), 탭 막대를 fixed 로 바꾸기, body 에만 overscroll-behavior 두기(아이폰 뷰포트에 안 먹음) |
| D-39 | workbox 설정에 skipWaiting: true 를 직접 넣는다. injectRegister: false(D-37 의 updates.ts 등록) 이면 vite-plugin-pwa 가 autoUpdate 라도 skipWaiting 을 켜 주지 않아, 새 SW 가 대기에 묶여 새 버전이 안 뜨고 안내도 안 떴다. [새로고침]은 대기 중인 SW 에 SKIP_WAITING 을 보내 깨운다 | [valid] | injectRegister 를 auto 로 되돌리기(열린 앱의 갱신 확인을 잃음), 앱을 완전히 닫으라고 안내만 하기 |
| D-40 | 가로 넘침을 막는다. 날짜·시간 입력란은 기본 모양(appearance)을 끄고 min-width 0 으로 칸에 맞춘다. 두 칸 줄은 minmax(0, 1fr). S6 머리줄 여행 이름은 줄임표. 지출 입력의 날짜·시간 한 줄(entry-pair)은 남은 폭을 3:2 로 나눠 겹치지 않게 한다. 그래도 남는 몇 px 은 #root 의 overflow-x: hidden 으로 화면이 옆으로 밀리지 않게 한다 | [valid] | #root overflow-x 만 숨기기(넘친 입력란이 잘려 보임), 날짜·시간을 직접 만든 고르개로 바꾸기 |
| D-41 | 설정 아이콘을 톱니바퀴로 바꾼다. 원과 빛살 여덟 줄 모양은 해 아이콘으로 읽혀 choan이 설정인지 몰랐다 | [valid] | 아이콘 옆에 "설정" 글자 붙이기 |
