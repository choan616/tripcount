# TripCount 체크리스트

남은 일만 둔다. 끝낸 항목은 지운다(이력은 커밋에 있다).

## 사용자가 할 일

- [ ] 영수증이 더 생기면 `bench/receipts/`에 넣고 `bench/truth.csv`에 정답을 더한다. 단계 0 은 12장으로 쟀다(목표 20장). 교통 영수증이 하나도 없다
- [ ] 여행지 일러스트(오사카·리스본·타이베이)를 만들어 `public/themes/<slug>/`에 넣는다. 자리와 크기는 `docs/design/*.dc.html` 참고
- [ ] 홈 화면 아이콘을 직접 만들 거라면 `public/icons/icon.svg`를 교체한다(현재는 자리 표시용)
- [ ] 결정 필요. ExchangeRate-API 키를 배포 사이트에 쓸지 정한다. 키 없이도 Frankfurter 로 환율이 들어온다(D-22). 키를 `.env.local`의 `VITE_EXCHANGERATE_API_KEY=`에 적고 빌드하면 오늘 환율만 그 키로 받는데, 정적 사이트라 키가 배포된 JS 에 그대로 보인다(D-23). GitHub Pages 배포(Actions)에는 넣지 않았다

## 단계 0 — OCR 검증

12장으로 쟀고 기본값을 정했다(흑백+대비 · PSM 6, D-26 / 금액 영역은 eng + 문자 제한, D-27). 결과는 `context-notes.md` 의 '단계 0 OCR 측정'.

- [ ] 로컬에서 `npm run dev` → `/bench/` 로 한 번 돌려 클라우드(node) 결과와 맞는지 본다. 클라우드는 브라우저가 없어 축소·회전을 따로 짠 node 러너로 쟀다
- [ ] 영수증이 늘면(20장 이상) 다시 돌려 D-26 을 확인한다
- [ ] bench 의 `whitelist · psm7` 조합은 영수증 전체를 한 줄로 읽어 판단에 못 쓴다. 단계 4 에서 영역 지정을 만들 때 잘라 낸 한 줄로 시험하도록 바꾼다

## 단계 1 — 기반

끝났다. 배포(https://choan616.github.io/tripcount/), iOS 홈 화면 설치, 오프라인 열기까지 실기기에서 확인했다.

## 단계 2 들어가기 전에 고칠 것

stage-reviewer 지적 여섯 중 다섯은 브랜치 `claude/tripcount-step2-prep` 에서 끝내고 main 에 합쳤다(DB 열기 실패 재시도, 새로고침 필요 상태, `--info` 대비, 마이그레이션 테스트, DB v2 인덱스 정리). 남은 것 하나다.

- [ ] 시작 파일 크기 가드를 `tests/` 에 더한다. 체크리스트 `[x]` 가드와 `tokens.css` 대비 테스트는 이미 있다(`tests/checklist.test.ts`, `tests/contrast.test.ts`). CLAUDE.md §7 의 대상 파일과 한도가 저장소에 없어 클라우드 세션이 수치를 몰랐다. 로컬 CLAUDE.md 에서 수치를 옮겨 `tests/checklist.test.ts` 옆에 둔다

## 단계 2 이후

- [ ] 단계 2 를 stage-reviewer 로 검토한다(클라우드 세션에는 서브에이전트 정의가 안 붙어 돌리지 못했다)
- [ ] Frankfurter 를 실기기 브라우저에서 직접 불러 CORS 가 열려 있는지 본다. 클라우드 세션에서는 프록시에 막혀 직접 못 불렀고 문서와 웹 조회로만 확인했다
- [ ] 키 경로를 쓴다면 ExchangeRate-API pair 응답의 `result`·`conversion_rate` 필드를 실제 응답으로 확인한다. 문서 페이지에서 필드 이름을 못 읽어 추정으로 짰다
- [ ] 영수증 사진 속 영수증이 작아 글자가 작은 문제: 긴 변 3200px 이 합계 5 → 6 으로 나았지만 읽기 시간이 2배라 기본은 1600px 에 둔다. 영수증 영역 자르기는 넣지 않았다(context-notes '단계 4 — 화면'). 실제 쓰면서 확인 필요가 너무 잦으면 다시 본다
- [ ] Tesseract 언어 데이터를 jsdelivr 대신 저장소에서 내보낼지 choan 이 정한다(D-30)
- [ ] S7 대기열이 새로고침에 사라지는 게 불편하면 IndexedDB 임시 저장을 단다(D-31)
- [ ] 결과 화면 등 다른 화면에서도 앱 묶음 크기를 보고 OCR 엔진을 동적 import 로 뗄지 정한다. 지금 앱 JS 는 390kB(gzip 125kB)
- [ ] S1 여행 목록의 '오늘 쓴 돈'·예산 진행 바를 단다. 날짜 없는(계획 중) 여행의 지출은 S5 가 생길 때까지 S3 에 안 보인다
- [ ] 로컬 개발에서 구글 로그인을 쓰려면 Google Cloud 콘솔 클라이언트의 승인된 JavaScript 원본에 `http://localhost:5173` 을 더하고 `.env.local` 에 ID 를 적는다
- [ ] 백업 알림을 확인한다: 마지막 백업이 7일 넘으면 여행 목록 위에 '마지막 백업이 N일 전이에요'가 뜨는지

## 급하지 않은 것

- [ ] `--accent: #FF7A59` 는 흰 바탕 2.57:1 이다. 글자가 없는 장식은 괜찮지만 진행 바·탭 표시처럼 상태를 전하는 요소로 쓰면 WCAG 1.4.11 의 3:1 에 걸린다. 쓰는 자리가 생길 때 `--accent-strong` 으로 바꿀지 본다
- [ ] 영수증 파서가 일정별·미배정 묶음(S5·S3)을 인덱스로 풀 수 있다고 기대하지 않는다. `by-schedule` 에 tripId 가 없고 스파스 인덱스라 `scheduleItemId` 없는 지출은 안 들어온다. 여행당 전량을 `by-trip-spentAt` + `tripRange(tripId)` 로 받아 JS 로 묶는다. 건수가 수백이라 괜찮다는 게 근거다
- [ ] `vite.config.ts` 의 `navigateFallback` 은 플러그인 기본값과 같고, `prefers-reduced-motion` 블록이 `tokens.css` 와 `global.css` 에 둘 있다. `KICKOFF.md` 와 `docs/KICKOFF.md` 는 바이트까지 같아 하나는 곧 어긋난다
- [ ] `bench/bench.ts` 가 파일명을 escape 없이 `innerHTML` 에 넣고, `revokeObjectURL` 이 `a.click()` 직후 동기로 돌아 브라우저에 따라 내려받기가 끊긴다. 로컬 전용이라 낮게 둔다
- [ ] `rotate` 와 `preprocess` 는 테스트가 없다(test environment 가 node 라 canvas 가 없다). 기울기 부호는 손으로 맞다고 확인했지만 `rotate` 방향이 뒤집히는 회귀는 `preprocess.test.ts` 가 못 잡는다
- [ ] 정산 켜고 끄기를 아이폰에서 확인한다: S2 '동행자끼리 정산하기'를 끄면 [정산] 탭과 지출 입력의 낸 사람·나눌 사람이 숨는지, 지출 '정산에서 빼기'를 고르면 송금에서 빠지고 결산 합계에는 남는지
- [ ] 새 버전 안내를 아이폰에서 확인한다: 다음 배포 뒤 홈 화면 앱을 열면 '새 버전이 있어요' 띠가 뜨는지, [새로고침]을 누르면 새 화면으로 바뀌는지
- [ ] 긴 화면 스크롤을 아이폰에서 확인한다: 지출 목록·결산·여행 편집을 끝까지 내렸을 때 + 버튼이 떨리지 않는지, 맨 아래 탭 막대·저장 버튼·마지막 줄이 눌리는지
- [ ] 가로 넘침을 아이폰에서 확인한다: 일정 편집·여행 편집·지출 입력·영수증 확인에서 화면이 옆으로 밀리지 않는지, 날짜·시간 칸이 칸 안에 들어오고 눌러서 고를 수 있는지
