# TripCount — 세션 시작 안내

## 현재 상태 (2026-12-12)
- 첫 번째 목표인 MVP(PRD 릴리스 1단계, `docs/implementation-plan.md` 구현 단계 0~6)는 코드로 구현돼 main 에 배포됐다. 동행자 공유(D-47~D-50)와 아이폰 홈 화면 앱 보정(D-51·D-52)도 들어갔다.
- 이 작업 상당수는 클라우드 세션(Claude Duet)에서 원격 저장소 main 에 바로 올렸다. 로컬 사본은 뒤처져 있을 수 있다.

## 후속 작업은 원격 저장소 확인부터
1. `git fetch origin` 후 `git status`, `git log --oneline HEAD..origin/main` 으로 원격에만 있는 커밋을 확인한다.
2. 로컬에 커밋하지 않은 변경이 없으면 `git pull --ff-only origin main` 으로 맞춘다. 있으면 먼저 사용자에게 묻는다.
3. 원격 main 의 변경 내역(`git log origin/main`, 필요하면 `git diff`)을 훑은 뒤 `checklist.md`, `context-notes.md`, `decisions.md` 를 읽고 이어 간다.
4. 원격에 `claude/project-thread-*` 작업 브랜치가 남아 있다. main 에 합쳐지지 않은 커밋이 있는지는 브랜치마다 `git log origin/main..origin/<브랜치>` 로 확인한다.
