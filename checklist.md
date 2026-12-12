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

stage-reviewer 지적 여섯 중 다섯은 브랜치 `claude/tripcount-step2-prep` 에서 끝냈다(DB 열기 실패 재시도, 새로고침 필요 상태, `--info` 대비, 마이그레이션 테스트, DB v2 인덱스 정리). 남은 것 하나다.

- [ ] 시작 파일 크기 가드를 `tests/` 에 더한다. 체크리스트 `[x]` 가드와 `tokens.css` 대비 테스트는 이미 있다(`tests/checklist.test.ts`, `tests/contrast.test.ts`). CLAUDE.md §7 의 대상 파일과 한도가 저장소에 없어 클라우드 세션이 수치를 몰랐다. 로컬 CLAUDE.md 에서 수치를 옮겨 `tests/checklist.test.ts` 옆에 둔다
- [ ] 브랜치 `claude/tripcount-step2-prep` 를 검토하고 main 에 합친다. main 에 올리면 Pages 에 배포되고, 이미 설치된 기기의 DB 가 v1 에서 v2 로 올라간다

## 단계 2 이후

- [ ] 단계 2 브랜치 `claude/project-thread-p68kvj` 를 실기기(iPhone)에서 열어 본다. 여행 만들기 → 일정 추가 → 동선 열기가 구글 지도 앱으로 넘어가는지, 날짜·시간 입력이 iOS 휠로 뜨는지 확인한 뒤 main 에 합친다
- [ ] 단계 2 를 stage-reviewer 로 검토한다(클라우드 세션에는 서브에이전트 정의가 안 붙어 돌리지 못했다)
- [ ] 로캘 팩 `number.decimalDigits` 를 단계 4 에서 쓸지 정한다. 금액 표시·변환은 `src/money.ts` 통화 코드 표로 정했다(D-09). 팩의 자릿수는 OCR 숫자 파싱 힌트로만 남길지, 스키마에서 뺄지 파서를 만들 때 본다
- [ ] 단계 3 에서 S3 를 채운다. 날짜 헤더의 그날 합계, 일정 카드의 '지출 N건 · 금액', 미배정 묶음(시안 S3). 단계 2 는 지출이 없어 일정만 보인다
- [ ] 단계 3 에서 여행 안 추가 버튼(시안의 코럴 원형 버튼)을 단다. 단계 2 는 일정 추가를 그날 목록 끝 '일정 추가' 링크로만 한다
- [ ] 단계 3 지출 입력(S6), `getRates` 공급원, 원화 미확정
- [ ] 단계 4 영수증 일괄 등록·OCR 워커·파서·확인 화면·영역 지정
- [ ] 단계 5 결산 차트·동행자 정산
- [ ] 단계 6 구글 드라이브 백업·복원

## 급하지 않은 것

- [ ] `--accent: #FF7A59` 는 흰 바탕 2.57:1 이다. 글자가 없는 장식은 괜찮지만 진행 바·탭 표시처럼 상태를 전하는 요소로 쓰면 WCAG 1.4.11 의 3:1 에 걸린다. 쓰는 자리가 생길 때 `--accent-strong` 으로 바꿀지 본다
- [ ] 영수증 파서가 일정별·미배정 묶음(S5·S3)을 인덱스로 풀 수 있다고 기대하지 않는다. `by-schedule` 에 tripId 가 없고 스파스 인덱스라 `scheduleItemId` 없는 지출은 안 들어온다. 여행당 전량을 `by-trip-spentAt` + `tripRange(tripId)` 로 받아 JS 로 묶는다. 건수가 수백이라 괜찮다는 게 근거다
- [ ] `vite.config.ts` 의 `navigateFallback` 은 플러그인 기본값과 같고, `prefers-reduced-motion` 블록이 `tokens.css` 와 `global.css` 에 둘 있다. `KICKOFF.md` 와 `docs/KICKOFF.md` 는 바이트까지 같아 하나는 곧 어긋난다
- [ ] `bench/bench.ts` 가 파일명을 escape 없이 `innerHTML` 에 넣고, `revokeObjectURL` 이 `a.click()` 직후 동기로 돌아 브라우저에 따라 내려받기가 끊긴다. 로컬 전용이라 낮게 둔다
- [ ] `rotate` 와 `preprocess` 는 테스트가 없다(test environment 가 node 라 canvas 가 없다). 기울기 부호는 손으로 맞다고 확인했지만 `rotate` 방향이 뒤집히는 회귀는 `preprocess.test.ts` 가 못 잡는다
