# TripCount 구현 시작 프롬프트

> 사용 방법. 이 폴더(docs/, .claude/, KICKOFF.md)를 새 저장소 루트에 그대로 둔 뒤 Claude Code를 열고, 아래 "프롬프트" 부분을 붙여 넣는다. 첫 세션은 `/model opus`, `/effort high`로 시작한다(단계 0·1 기준).

---

## 프롬프트

여행 가계부 PWA "TripCount"의 구현을 시작한다. 기획은 끝났고, 이 세션부터 코드로 옮긴다.

### 먼저 읽을 것
1. `docs/PRD.md` — 기능 요구사항(F-01~F-29), 결정 사항, OCR 파싱 규칙, 데이터 모델, 릴리스 단계
2. `docs/implementation-plan.md` — 화면 10개(S1~S10) 설계, 화면 흐름, 구현 단계 0~6, 단계별 추천 모델, 세션·서브에이전트 운영
3. `docs/design/*.dc.html` — 선택된 B안 시안 5화면(S1·S3·S6·S7·S9). 브라우저로 열어 보는 참고용이며, 레이아웃·색·문구의 기준이다. 코드로 그대로 옮기지 않는다
4. `.claude/agents/` — 서브에이전트 3개(data-writer, receipt-fixture-writer, stage-reviewer)

### 확정된 것 (문서와 다르면 문서가 우선)
- 스택은 React + Vite + TypeScript, PWA, 로컬 우선(IndexedDB). yomenai 모노레포가 아닌 별도 저장소
- OCR은 Tesseract.js. 외부 AI API는 쓰지 않는다
- 참고 구현은 yomenai(github.com/choan616/dokugakusha의 apps/yomenai)
  - `src/dict/ocr.ts`, `public/ocr/`: Tesseract.js 자산 구성과 로딩 방식
  - `src/app/CameraFind.tsx`: 화면 좌표를 원본 좌표로 바꿔 잘라 인식하는 방식(영역 지정에 재사용)
  - `src/sync/googleDrive.ts`: 구글 드라이브 백업(GIS 로그인 + drive.file 범위)
- 파서는 공통 엔진(형태 필터 → 라벨 판정 → 계산 검증 → 위치)과 로캘 팩 JSON(한국·일본·영어권)으로 나눈다
- 금액은 통화 최소 단위 정수로 저장한다. 현금은 환율 API로 원화 환산, 카드는 현지 금액만 저장하고 원화는 사용자가 따로 입력('원화 미확정' 표시)
- 환율은 `getRates(date)` 하나로 감싸고, 공급원(ExchangeRate-API 직접 호출 / Apps Script 중계)은 설정값으로 고른다. 키는 코드에 넣지 않고 `.env`(커밋 제외)나 설정 화면에서 읽는다
- 지도는 MVP에서 구글 지도 링크(Maps URLs)만 쓴다. 장소 검색과 앱 안 지도는 v1
- 디자인은 B안 '여행의 설렘'이다. 일러스트는 사용자가 직접 만들므로, 시안의 그림 자리는 교체 가능한 이미지 슬롯으로 둔다

### 작업 방식
1. 코딩 전에 계획을 한국어로 정리하고, 저장소 루트에 `checklist.md`와 `context-notes.md`를 만든다. 결정과 이유는 `context-notes.md`에 계속 덧붙인다
2. `docs/implementation-plan.md`의 구현 단계 순서대로 한 단계씩 진행한다. 단계마다 완료 기준을 테스트로 확인한 뒤 커밋하고, `stage-reviewer`로 검토받는다
3. 단계가 바뀌면 사용자가 `/clear`와 `/model`·`/effort`를 바꿀 수 있도록, 단계 끝에 다음 단계의 추천 모델·effort를 알려 준다
4. 데이터 파일(로캘 팩, 가게명 사전, 기본 분류)은 `data-writer`, 회귀 테스트 픽스처는 `receipt-fixture-writer`에 맡긴다
5. 새 소스 파일 첫 줄에 역할을 설명하는 한국어 한 줄 주석을 단다(설정 파일 제외)
6. 의미 단위로 커밋한다. 의존성 설치, 파일 대량 삭제, 푸시 같은 되돌리기 어려운 작업은 실행 전에 묻는다

### 이번 세션의 범위
- **단계 1 기반.** 저장소 골격(Vite + React + TS + PWA), IndexedDB 스키마(문서의 데이터 모델 기준, 마이그레이션 고려), B안 디자인 토큰. 완료 기준은 빈 앱이 홈 화면에 설치되고 오프라인으로 열리는 것
- **단계 0 측정 하네스.** `bench/` 아래 측정 스크립트, `bench/truth.csv` 양식, 로캘 팩 스키마(`src/ocr/locale/schema.json`)와 데이터 검증 스크립트(`npm run validate:data`)를 만든다. 영수증 사진 20장과 정답(`truth.csv`)은 사용자가 넣으므로, 넣을 위치와 형식을 안내하고 측정은 그 뒤에 돌린다

### 시작 전에 확인할 것 (하나씩 묻는다)
- 저장소 위치와 GitHub 계정(개인 저장소라면 개인 계정용 경로 아래에 만드는지)
- 배포 대상(GitHub Pages 여부)

### 남은 과제 (이번 세션에서 하지 않음)
- Apps Script 시트 연동(F-20), 장소 검색·앱 안 지도(F-28·29), 여행지 테마(F-26)는 v1
- B안 코럴 버튼(#FF7A59)의 흰 글자 대비는 약 2.6:1로 기준(4.5:1)에 못 미친다. 토큰을 만들 때 코럴을 진하게 할지 사용자에게 확인한다
