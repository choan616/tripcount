# TripCount 체크리스트

남은 일만 둔다. 끝낸 항목은 지운다(이력은 커밋에 있다).

## 사용자가 할 일

- [ ] 영수증 사진 20장을 `bench/receipts/`에 넣는다. 파일명이 곧 id가 된다(예: `jp-conv-01.jpg`). 한국·일본 편의점·식당·교통을 섞는다
- [ ] `bench/truth.csv`에 사진을 직접 보고 정답을 적는다. 양식은 `bench/README.md`
- [ ] 여행지 일러스트(오사카·리스본·타이베이)를 만들어 `public/themes/<slug>/`에 넣는다. 자리와 크기는 `docs/design/*.dc.html` 참고
- [ ] 홈 화면 아이콘을 직접 만들 거라면 `public/icons/icon.svg`를 교체한다(현재는 자리 표시용)
- [ ] ExchangeRate-API 키를 `.env.local`에 `VITE_EXCHANGERATE_API_KEY=`로 적는다. 단계 3에서 쓴다. 커밋 대상이 아니다
- [ ] 결정 필요. `bench/receipts/`와 `bench/truth.csv`는 개인 지출 내역이라 `.gitignore`에 넣었다. 단계 4의 회귀 테스트 픽스처(`tests/fixtures/receipts/*.json`)에는 같은 영수증의 OCR 텍스트와 금액·가게명이 들어간다. public 저장소이므로 픽스처를 커밋할지, 아니면 픽스처도 제외하고 테스트를 로컬에서만 돌릴지 정한다

## 단계 0 — OCR 검증

하네스는 올라갔다. 사진과 정답이 들어오면 돌리면 된다.

- [ ] 측정 전에 `bench/score.ts` 날짜 적중을 좁힌다. `digitsOnly(text).includes(d)` 는 텍스트 전체 숫자를 한 줄로 이어 붙여 찾아서, 6자리 `YYMMDD` 가 무관한 숫자 둘 사이에 걸쳐 우연히 맞을 수 있다. 줄·토큰 안으로 범위를 제한하고 테스트로 못 박는다. 이 수치로 전처리 기본값을 정하므로 지표가 부풀면 결정이 틀어진다
- [ ] 측정 전에 `src/ocr/preprocess.ts` `estimateDeskewDeg` 의 표본 격자를 본다. 앱은 긴 변 1600px 라 `stride = 4` 인데, 이 구간에서 점 표본 에일리어싱으로 0.5~1° 가 남는다(합성 영수증으로 재서 3°→2.5°, 6°→5.5°). 축소할 때 박스 평균을 쓰거나 `SKEW_SAMPLE_SIDE` 를 올린다. 기존 테스트는 400×400(stride 1)만 써서 못 잡는다. 실제 영수증에서 이 오차가 적중률을 얼마나 깎는지는 측정해야 안다
- [ ] 사진 20장이 들어온 뒤 `npm run dev`로 `/bench/`를 열어 측정을 돌린다
- [ ] 전처리 조합(원본 / 흑백+대비 / Otsu 이진화 / 기울기 보정)과 PSM 4·6을 비교해 기본값을 정한다
- [ ] 영역 지정 조건(PSM 7 + `tessedit_char_whitelist`)이 LSTM 엔진에서 듣는지 확인한다
- [ ] 측정 결과와 결정을 `context-notes.md`에 적고 `decisions.md`를 갱신한다
- [ ] `receipt-fixture-writer`로 `tests/fixtures/receipts/*.json` 픽스처를 만든다

## 단계 1 — 기반

끝났다. 배포(https://choan616.github.io/tripcount/), iOS 홈 화면 설치, 오프라인 열기까지 실기기에서 확인했다.

## 단계 2 들어가기 전에 고칠 것

stage-reviewer 가 올린 것 중 화면이 붙기 전에 처리하는 편이 싼 것들이다. 앞의 셋은 코드 두세 줄이고, 뒤의 셋은 테스트·스키마 정리다.

- [ ] `src/db/index.ts` 열기 실패가 영구 캐시된다. `connection ??= openDB(...)` 는 거부된 Promise 도 들고 있어, 한 번 실패하면 새로고침 전까지 계속 같은 거부를 돌려준다. `.catch` 로 `connection = null` 후 rethrow
- [ ] `src/db/index.ts` `blocking()` 이 연결을 닫은 뒤 돌아올 길이 없다. 다시 열면 코드에 박힌 `DB_VERSION` 으로 열려 해서 VersionError 다. 조용히 닫지 말고 '새로고침 필요' 상태를 남긴다. v2 를 올리는 날 터진다
- [ ] `src/styles/tokens.css` `--info: #2D7DD2` 가 흰 바탕에서 4.22:1 이다. `global.css` 에서 링크 색으로 쓰므로 AA 미달이다
- [ ] `src/db/index.test.ts` 에 v1→v2 올리기 테스트가 없다. `index.ts` 주석이 "구버전 기기가 블록을 차례로 지난다"고 약속하는데 고정하는 게 없다. fake-indexeddb 로 v1 에 쓴 뒤 블록을 하나 더 붙인 v2 로 다시 열어 데이터가 남고 새 인덱스가 생기는지 본다
- [ ] 쓰기 비용만 더하는 인덱스를 뺀다. `expenses.by-trip` 은 `by-trip-spentAt` 의 bound 범위(`[tripId,'']`~`[tripId,'\uffff']`)가 전부 덮는다. `scheduleItems` 의 `by-trip`/`by-trip-date` 도 같다. 스키마를 바꾸는 일이라 DB 버전을 올리게 되니 아직 쓰는 데이터가 없는 지금이 싸다
- [ ] CLAUDE.md §7 크기 가드 테스트를 `tests/` 에 만든다(체크리스트에 끝난 항목이 남거나 시작 파일이 한도를 넘으면 실패). `vite.config.ts` test include 에 `tests/**/*.test.ts` 가 이미 있는데 디렉터리가 없다. 같은 자리에 `tokens.css` 를 읽어 D-03 대비 수치를 계산하는 테스트도 둔다

## 단계 2 이후

- [ ] 단계 2 여행·일정(S1~S4), 분류 관리, 구글 지도 링크
- [ ] 단계 3 전에 통화 소수 자릿수의 출처를 하나로 정한다. `decisions.md` D-09 는 "`src/money.ts` 의 표", `src/db/schema.ts` 주석은 "로캘 팩의 `number.decimalDigits`" 라 하는데 `src/money.ts` 는 없다. 로캘 팩은 나라 단위고 통화는 여행 안에서 섞이므로(일본 여행의 USD 영수증) 통화 코드 기준 표가 맞아 보인다. 정하면 D-09 와 schema.ts 주석을 같이 고친다
- [ ] 단계 3 지출 입력(S6), `getRates` 공급원, 원화 미확정
- [ ] 단계 4 영수증 일괄 등록·OCR 워커·파서·확인 화면·영역 지정
- [ ] 단계 5 결산 차트·동행자 정산
- [ ] 단계 6 구글 드라이브 백업·복원

## 급하지 않은 것

- [ ] `--accent: #FF7A59` 는 흰 바탕 2.57:1 이다. 글자가 없는 장식은 괜찮지만 진행 바·탭 표시처럼 상태를 전하는 요소로 쓰면 WCAG 1.4.11 의 3:1 에 걸린다. 쓰는 자리가 생길 때 `--accent-strong` 으로 바꿀지 본다
- [ ] 영수증 파서가 일정별·미배정 묶음(S5·S3)을 인덱스로 풀 수 있다고 기대하지 않는다. `by-schedule` 에 tripId 가 없고 스파스 인덱스라 `scheduleItemId` 없는 지출은 안 들어온다. 여행당 `by-trip` 전량을 받아 JS 로 묶는다. 건수가 수백이라 괜찮다는 게 근거다
- [ ] `vite.config.ts` 의 `navigateFallback` 은 플러그인 기본값과 같고, `prefers-reduced-motion` 블록이 `tokens.css` 와 `global.css` 에 둘 있다. `KICKOFF.md` 와 `docs/KICKOFF.md` 는 바이트까지 같아 하나는 곧 어긋난다
- [ ] `bench/bench.ts` 가 파일명을 escape 없이 `innerHTML` 에 넣고, `revokeObjectURL` 이 `a.click()` 직후 동기로 돌아 브라우저에 따라 내려받기가 끊긴다. 로컬 전용이라 낮게 둔다
- [ ] `rotate` 와 `preprocess` 는 테스트가 없다(test environment 가 node 라 canvas 가 없다). 기울기 부호는 손으로 맞다고 확인했지만 `rotate` 방향이 뒤집히는 회귀는 `preprocess.test.ts` 가 못 잡는다
