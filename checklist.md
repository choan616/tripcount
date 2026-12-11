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

- [ ] 사진 20장이 들어온 뒤 `npm run dev`로 `/bench/`를 열어 측정을 돌린다
- [ ] 전처리 조합(원본 / 흑백+대비 / Otsu 이진화 / 기울기 보정)과 PSM 4·6을 비교해 기본값을 정한다
- [ ] 영역 지정 조건(PSM 7 + `tessedit_char_whitelist`)이 LSTM 엔진에서 듣는지 확인한다
- [ ] 측정 결과와 결정을 `context-notes.md`에 적고 `decisions.md`를 갱신한다
- [ ] `receipt-fixture-writer`로 `tests/fixtures/receipts/*.json` 픽스처를 만든다

## 단계 1 — 기반

배포까지 끝났다(https://choan616.github.io/tripcount/). 남은 건 실기기 확인뿐이다.

- [ ] 폰에서 https://choan616.github.io/tripcount/ 를 열어 화면 아래 '서비스워커' 패널을 읽는다. 등록 성공/실패와 캐시 개수가 찍힌다
- [ ] 그 결과에 따라 오프라인 열기를 고친 뒤 홈 화면 설치와 오프라인 열기를 확인한다
- [ ] 확인이 끝나면 App.tsx 의 서비스워커 진단 패널을 지운다

## 단계 2 이후

- [ ] 단계 2 여행·일정(S1~S4), 분류 관리, 구글 지도 링크
- [ ] 단계 3 지출 입력(S6), `getRates` 공급원, 원화 미확정
- [ ] 단계 4 영수증 일괄 등록·OCR 워커·파서·확인 화면·영역 지정
- [ ] 단계 5 결산 차트·동행자 정산
- [ ] 단계 6 구글 드라이브 백업·복원
