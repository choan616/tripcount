# TripCount — 세션 시작 안내

이 파일에는 진행 상태를 적지 않는다. 상태는 아래 문서와 커밋 내역에 있고 단계마다 main 에서 갱신된다. 작업 상당수를 클라우드 세션(Claude Duet)에서 원격 main 에 바로 올리므로 로컬 사본은 뒤처져 있을 수 있다.

## 시작하면 원격 저장소 확인부터
1. `git fetch origin` 후 `git status`, `git log --oneline HEAD..origin/main` 으로 원격에만 있는 커밋을 확인한다.
2. 로컬에 커밋하지 않은 변경이 없으면 `git pull --ff-only origin main` 으로 맞춘다. 있으면 먼저 사용자에게 묻는다.
3. 원격 main 의 변경 내역(`git log origin/main`, 필요하면 `git diff`)을 훑는다.
4. 원격에 `claude/project-thread-*` 작업 브랜치가 남아 있을 수 있다. main 에 합쳐지지 않은 커밋이 있는지는 브랜치마다 `git log origin/main..origin/<브랜치>` 로 확인한다.

## 상태는 여기서 읽는다
- `checklist.md` — 남은 일. 끝낸 항목은 지운다
- `decisions.md` — 결정 기록(D-번호)
- `context-notes.md` — 작업하며 남긴 맥락
- `docs/PRD.md` — 기능 목록(F-번호)과 우선순위
- `docs/` 의 계획 문서 — 지금 진행 중인 단계 계획(`checklist.md` 섹션 제목이 가리킨다)
