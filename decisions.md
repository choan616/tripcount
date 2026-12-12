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
| D-10 | Tesseract 자산은 `public/ocr/`에 두고 SW 런타임 캐시(CacheFirst)로 받는다. 프리캐시에 넣지 않는다 | [valid] | 프리캐시 포함, IndexedDB 캐시(`cacheMethod` 기본값) |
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
