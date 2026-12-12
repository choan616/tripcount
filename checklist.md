# TripCount 체크리스트

남은 일만 둔다. 끝낸 항목은 지운다(이력은 커밋에 있다).

## 사용자가 할 일

- [ ] 영수증이 더 생기면 `bench/receipts/`에 넣고 `bench/truth.csv`에 정답을 더한다. 단계 0 은 12장으로 쟀다(목표 20장). 교통 영수증이 하나도 없다
- [ ] 여행지 일러스트(오사카·리스본·타이베이)를 만들어 `public/themes/<slug>/`에 넣는다. 자리와 크기는 `docs/design/*.dc.html` 참고
- [ ] 홈 화면 아이콘을 직접 만들 거라면 `public/icons/icon.svg`를 교체한다(현재는 자리 표시용)
- [ ] 결정 필요. ExchangeRate-API 키를 배포 사이트에 쓸지 정한다. 키 없이도 Frankfurter 로 환율이 들어온다(D-22). 키를 `.env.local`의 `VITE_EXCHANGERATE_API_KEY=`에 적고 빌드하면 오늘 환율만 그 키로 받는데, 정적 사이트라 키가 배포된 JS 에 그대로 보인다(D-23). GitHub Pages 배포(Actions)에는 넣지 않았다
- [ ] 결정 필요. `bench/receipts/`와 `bench/truth.csv`는 개인 지출 내역이라 `.gitignore`에 넣었다. 단계 4의 회귀 테스트 픽스처(`tests/fixtures/receipts/*.json`)에는 같은 영수증의 OCR 텍스트와 금액·가게명이 들어간다. public 저장소이므로 픽스처를 커밋할지, 아니면 픽스처도 제외하고 테스트를 로컬에서만 돌릴지 정한다

## 단계 0 — OCR 검증

12장으로 쟀고 기본값을 정했다(흑백+대비 · PSM 6, D-26 / 금액 영역은 eng + 문자 제한, D-27). 결과는 `context-notes.md` 의 '단계 0 OCR 측정'.

- [ ] 로컬에서 `npm run dev` → `/bench/` 로 한 번 돌려 클라우드(node) 결과와 맞는지 본다. 클라우드는 브라우저가 없어 축소·회전을 따로 짠 node 러너로 쟀다
- [ ] 영수증이 늘면(20장 이상) 다시 돌려 D-26 을 확인한다
- [ ] 단계 4 전처리에 영수증 영역 자르기(PRD '여백 자르기')를 넣을지 정한다. 긴 변을 3200px 로 키우면 합계 6 → 7, 날짜 5 → 8 이었다. 사진 속 영수증이 작아 글자가 작은 게 가장 큰 원인으로 보인다
- [ ] bench 의 `whitelist · psm7` 조합은 영수증 전체를 한 줄로 읽어 판단에 못 쓴다. 단계 4 에서 영역 지정을 만들 때 잘라 낸 한 줄로 시험하도록 바꾼다
- [ ] `receipt-fixture-writer`로 `tests/fixtures/receipts/*.json` 픽스처를 만든다(커밋 여부는 위 '결정 필요')

## 단계 1 — 기반

끝났다. 배포(https://choan616.github.io/tripcount/), iOS 홈 화면 설치, 오프라인 열기까지 실기기에서 확인했다.

## 단계 2 들어가기 전에 고칠 것

stage-reviewer 지적 여섯 중 다섯은 브랜치 `claude/tripcount-step2-prep` 에서 끝내고 main 에 합쳤다(DB 열기 실패 재시도, 새로고침 필요 상태, `--info` 대비, 마이그레이션 테스트, DB v2 인덱스 정리). 남은 것 하나다.

- [ ] 시작 파일 크기 가드를 `tests/` 에 더한다. 체크리스트 `[x]` 가드와 `tokens.css` 대비 테스트는 이미 있다(`tests/checklist.test.ts`, `tests/contrast.test.ts`). CLAUDE.md §7 의 대상 파일과 한도가 저장소에 없어 클라우드 세션이 수치를 몰랐다. 로컬 CLAUDE.md 에서 수치를 옮겨 `tests/checklist.test.ts` 옆에 둔다

## 단계 2 이후

- [ ] 단계 2 를 실기기(iPhone)의 배포 사이트에서 열어 본다. main 에는 실기기 확인 전에 합쳤다. 여행 만들기 → 일정 추가 → 동선 열기가 구글 지도 앱으로 넘어가는지, 날짜·시간 입력이 iOS 휠로 뜨는지 본다
- [ ] 단계 2 를 stage-reviewer 로 검토한다(클라우드 세션에는 서브에이전트 정의가 안 붙어 돌리지 못했다)
- [ ] 로캘 팩 `number.decimalDigits` 를 단계 4 에서 쓸지 정한다. 금액 표시·변환은 `src/money.ts` 통화 코드 표로 정했다(D-09). 팩의 자릿수는 OCR 숫자 파싱 힌트로만 남길지, 스키마에서 뺄지 파서를 만들 때 본다
- [ ] 단계 3 을 실기기(iPhone)의 배포 사이트에서 열어 본다. main 에는 실기기 확인 전에 합쳤다. 코럴 버튼 → 지출 입력, 엔화 현금이 환율로 원화가 붙는지, 카드는 '원화 미확정'으로 남는지, S3 날짜 헤더 합계·일정 카드 '지출 N건'·미배정 묶음, 지출 고치기·지우기, 설정의 환율 공급원
- [ ] Frankfurter 를 실기기 브라우저에서 직접 불러 CORS 가 열려 있는지 본다. 클라우드 세션에서는 프록시에 막혀 직접 못 불렀고 문서와 웹 조회로만 확인했다
- [ ] 키 경로를 쓴다면 ExchangeRate-API pair 응답의 `result`·`conversion_rate` 필드를 실제 응답으로 확인한다. 문서 페이지에서 필드 이름을 못 읽어 추정으로 짰다
- [ ] 단계 4 영수증 일괄 등록·OCR 워커·파서·확인 화면·영역 지정
- [ ] 단계 4 에서 S6 영수증 사진 붙이기(F-09), S3 미배정 길게 눌러 일정으로 끌기, 코럴 버튼 메뉴(영수증 찍기·직접 입력), S5 지출 목록을 단다. 단계 3 은 미배정 지출을 눌러 S6 에서 일정을 고른다
- [ ] S1 여행 목록의 '오늘 쓴 돈'·예산 진행 바를 단다. 날짜 없는(계획 중) 여행의 지출은 S5 가 생길 때까지 S3 에 안 보인다
- [ ] 단계 5 결산 차트·동행자 정산
- [ ] 단계 6 구글 드라이브 백업·복원

## 급하지 않은 것

- [ ] `--accent: #FF7A59` 는 흰 바탕 2.57:1 이다. 글자가 없는 장식은 괜찮지만 진행 바·탭 표시처럼 상태를 전하는 요소로 쓰면 WCAG 1.4.11 의 3:1 에 걸린다. 쓰는 자리가 생길 때 `--accent-strong` 으로 바꿀지 본다
- [ ] 영수증 파서가 일정별·미배정 묶음(S5·S3)을 인덱스로 풀 수 있다고 기대하지 않는다. `by-schedule` 에 tripId 가 없고 스파스 인덱스라 `scheduleItemId` 없는 지출은 안 들어온다. 여행당 전량을 `by-trip-spentAt` + `tripRange(tripId)` 로 받아 JS 로 묶는다. 건수가 수백이라 괜찮다는 게 근거다
- [ ] `vite.config.ts` 의 `navigateFallback` 은 플러그인 기본값과 같고, `prefers-reduced-motion` 블록이 `tokens.css` 와 `global.css` 에 둘 있다. `KICKOFF.md` 와 `docs/KICKOFF.md` 는 바이트까지 같아 하나는 곧 어긋난다
- [ ] `bench/bench.ts` 가 파일명을 escape 없이 `innerHTML` 에 넣고, `revokeObjectURL` 이 `a.click()` 직후 동기로 돌아 브라우저에 따라 내려받기가 끊긴다. 로컬 전용이라 낮게 둔다
- [ ] `rotate` 와 `preprocess` 는 테스트가 없다(test environment 가 node 라 canvas 가 없다). 기울기 부호는 손으로 맞다고 확인했지만 `rotate` 방향이 뒤집히는 회귀는 `preprocess.test.ts` 가 못 잡는다
