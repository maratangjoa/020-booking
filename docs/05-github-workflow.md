# GitHub 작업 규칙 — O2O Travel (가칭)

> 저장소: https://github.com/maratangjoa/020-booking
> 실제 회사에서 쓰는 방식(GitHub Flow + Conventional Commits + PR 리뷰 + CI)을 1인 개발에 맞게 줄였다.
> 혼자 해도 같은 절차를 지키는 이유: 면접관이 커밋 기록과 PR을 보고 "팀에서 일할 수 있는 사람인지"를 판단하기 때문이다.

## 1. 한 장 요약

```mermaid
flowchart LR
  I[이슈 만들기<br/>#12 할 일 적기] --> B[브랜치 만들기<br/>feat/12-stay-filter]
  B --> C[작게 커밋<br/>feat: ...]
  C --> P[push]
  P --> PR[PR 열기<br/>Closes #12]
  PR --> CI{CI 통과?<br/>lint·test·build}
  CI -- 실패 --> C
  CI -- 통과 --> R[셀프 리뷰 /<br/>코드 리뷰]
  R --> M[Squash merge<br/>→ main]
  M --> D[브랜치 삭제]
```

**규칙 하나만 기억한다면:** `main`에는 직접 커밋하지 않는다. 모든 변경은 브랜치 → PR → CI 통과 → merge 순서로만 들어간다.

## 2. 브랜치 전략: GitHub Flow

| 방식 | 구조 | 언제 쓰나 |
|---|---|---|
| **GitHub Flow (채택)** | `main` + 짧게 사는 작업 브랜치 | 웹 서비스처럼 자주 배포하는 팀. 대부분의 스타트업·여행 플랫폼 |
| Git Flow | `main`, `develop`, `release/*`, `hotfix/*` | 앱스토어 심사처럼 버전을 묶어 출시하는 팀 |

- `main` = **언제든 배포 가능한 상태**. 깨진 코드가 들어가면 안 된다.
- 작업 브랜치는 하루~사흘 안에 merge한다. 오래 살수록 충돌이 커진다.

### 브랜치 이름

`<종류>/<이슈번호>-<짧은-설명>` (영어 소문자, 하이픈)

| 종류 | 뜻 | 예시 |
|---|---|---|
| `feat/` | 새 기능 | `feat/12-stay-filter` |
| `fix/` | 버그 수정 | `fix/31-coupon-expiry-nan` |
| `docs/` | 문서만 | `docs/7-github-rules` |
| `refactor/` | 동작은 같고 구조만 개선 | `refactor/40-split-checkout` |
| `test/` | 테스트만 추가 | `test/18-pricing-edge-cases` |
| `chore/` | 설정·의존성·빌드 | `chore/5-ci-workflow` |
| `hotfix/` | 운영 중 긴급 수정 | `hotfix/99-payment-500` |

## 3. 커밋 규칙: Conventional Commits

```
<type>: <무엇을 했는지, 현재형, 50자 이내>

<왜 바꿨는지 — 필요할 때만, 72자 줄바꿈>

Closes #12
```

- **type**은 브랜치 종류와 같다: `feat` `fix` `docs` `refactor` `test` `chore` `perf` `ci`.
- 제목은 "무엇을", 본문은 "왜"를 쓴다. "어떻게"는 코드가 말해 준다.
- **한 커밋 = 한 가지 이유.** "로그인 수정 + 버튼 색 변경"은 커밋 두 개다.
- 이 저장소는 영어 제목으로 통일한다 (기존 커밋과 맞춤, 해외 리뷰어도 읽을 수 있게).

| 좋은 예 | 나쁜 예 |
|---|---|
| `fix: treat invalid coupon expiry as expired` | `수정` |
| `feat: add price-range filter to stay results` | `update files` |
| `docs: add admin separation design` | `asdf` / `wip` |

> **왜 이렇게 쓰나:** type이 있으면 `git log`만 보고 기능/버그를 구분할 수 있고, 나중에 릴리스 노트를 자동으로 만들 수 있다.

## 4. Pull Request(PR) 규칙

PR = "이 브랜치를 main에 합쳐 주세요"라는 요청서. 리뷰와 기록이 남는 곳이다.

1. **작게.** 변경 400줄 이하를 목표로 한다. 크면 리뷰가 대충 된다.
2. **템플릿을 채운다** ([.github/pull_request_template.md](../.github/pull_request_template.md)): 무엇을/왜, 확인 방법, 화면이면 스크린샷.
3. **이슈를 연결한다**: 본문에 `Closes #12` → merge되면 이슈가 자동으로 닫힌다.
4. **CI가 초록색이어야** merge할 수 있다.
5. **셀프 리뷰**: 올리기 전에 GitHub의 "Files changed" 탭에서 내 diff를 처음 보는 사람처럼 한 줄씩 읽는다. 1인 개발에서는 AI 리뷰(code-reviewer, Codex)를 **보조 수단**으로 함께 쓴다. AI는 결함을 놓치거나 틀리게 지적할 수 있으므로, 지적 하나하나를 코드로 직접 확인하고 merge 결정과 책임은 변경자가 진다.
6. **Squash merge**를 쓴다: PR 안의 잔 커밋들이 main에는 커밋 하나로 깔끔하게 들어간다.
7. merge 후 브랜치는 삭제한다 (GitHub 설정에서 자동 삭제 켜기).

## 5. main 브랜치 보호 (GitHub 설정에서 직접 켜야 함)

Settings → Rules → Rulesets → New branch ruleset → 대상 `main`:

| 설정 | 값 | 이유 |
|---|---|---|
| Require a pull request before merging | ON (승인 수 0 — 혼자니까) | main 직접 push 차단 |
| Require status checks to pass | ON → 첫 PR에서 CI가 한 번 돈 뒤, 목록에 뜨는 체크(`CI / web`로 보이는 항목) 선택 | 테스트 깨진 코드 차단 |
| Require linear history | ON | merge commit 차단, 기록이 일직선 |

- 체크가 목록에 안 보이면: 아직 CI가 한 번도 안 돈 것이다. PR을 하나 열어 Actions 탭에서 실행을 확인한 뒤 다시 고른다.
- linear history만으로는 squash만 허용되지 않는다(rebase merge도 일직선). squash만 쓰려면 아래 General 설정에서 다른 방식을 끈다.
| Block force pushes | ON | 기록 덮어쓰기 차단 |
| Restrict deletions | ON | main 삭제 차단 |

Settings → General → Pull Requests: "Allow squash merging"만 켜고 **"Allow merge commits"·"Allow rebase merging"은 끄기**, "Automatically delete head branches" 켜기.

## 6. CI (자동 검사)

[.github/workflows/ci.yml](../.github/workflows/ci.yml): PR과 main push마다 `web/`에서 아래를 돌린다.

`npm ci` → `npm run lint` → 타입 검사(`tsc --noEmit`) → `npm test` → `npm run build`

하나라도 실패하면 PR에 빨간 X가 뜨고, 5번 설정을 켜면 merge 버튼이 막힌다.
DB 마이그레이션 자동 검사(실제 Postgres에 적용해 보기)는 백엔드 단계에서 추가한다 — [07-roadmap.md](07-roadmap.md).

## 7. 비밀값(Secret) 규칙 — 가장 중요

- **절대 커밋하지 않는 것:** `.env`, API 키, DB 비밀번호, 토스 시크릿 키, 서비스 계정 JSON, 개인키(`*.pem`).
- 루트 `.gitignore`가 `.env*`, `*.pem`, `*.key`를 막는다. 필요한 변수 이름은 값 없이 `.env.example`에 적는다.
- `.gitignore`는 **아직 추적되지 않은 파일**에만 효과가 있다. 이미 커밋된 파일은 `git rm --cached <파일>`로 추적을 끊어야 하고, 그 전 기록에는 남아 있다(→ 아래 "실수로 커밋했다면"). 커밋 전 `git status`로 담긴 파일 목록을 확인한다.
- CI·배포에 필요한 값은 **GitHub → Settings → Secrets and variables → Actions**에 넣는다.
- Next.js에서 `NEXT_PUBLIC_`로 시작하는 변수는 **브라우저에 그대로 공개된다.** 비밀값에 절대 붙이지 않는다.
- 실수로 커밋했다면: **커밋을 지워도 이미 유출된 것**으로 본다. 그 키를 즉시 폐기·재발급하는 게 먼저다. (공개 저장소는 봇이 몇 분 안에 긁어 간다.)
- GitHub Settings → Code security에서 **Secret scanning + Push protection**을 켠다 (공개 저장소 무료).

## 8. 버전과 릴리스

- 의미 있는 단계마다 태그: `v0.1.0`(고객 웹 Mock 완성), `v0.2.0`(백엔드 연결), `v1.0.0`(배포·포트폴리오 공개).
- 규칙(SemVer): `주.부.수` — 호환 깨짐 / 기능 추가 / 버그 수정.
- GitHub Releases에 변경 요약을 적는다 → 포트폴리오 "개발 과정" 근거가 된다.

## 9. 이미 적용된 DB 마이그레이션은 고치지 않는다

`db/migration/V1~V8`은 Supabase에 적용됐다(2026-12-21). 이제부터 스키마 변경은 **새 파일 `V9__...sql`** 로만 한다.
이미 적용된 파일을 고치면 "내 컴퓨터의 DB"와 "운영 DB"가 서로 다른 상태가 된다.

## 10. 하루 작업 순서 (명령어)

```bash
git switch main && git pull                 # 최신 main 받기
git switch -c feat/12-stay-filter           # 브랜치 만들기
# ... 코드 작업 ...
cd web && npm run lint && npx tsc --noEmit && npm test && npm run build   # CI와 같은 검사
cd ..
git add -p                                  # 바뀐 부분을 하나씩 보고 담기
git commit -m "feat: add price-range filter to stay results"
git push -u origin feat/12-stay-filter      # 처음 push
# GitHub에서 PR 열기 → CI 통과 → Squash merge → 브랜치 삭제
git switch main && git pull && git branch -d feat/12-stay-filter
```

### 처음 한 번 (최초 업로드)

원격 주소는 이미 연결돼 있다 (`git remote -v` → `origin https://github.com/maratangjoa/020-booking.git`).
이 컴퓨터에 GitHub 로그인 정보가 없으므로 한 번만 로그인한다.

```bash
sudo apt install gh          # GitHub 공식 CLI
gh auth login                # GitHub.com → HTTPS → 브라우저로 로그인
gh auth setup-git            # git이 이 로그인을 쓰도록 연결
cd ~/Documents/Dev/o2o-booking
git ls-remote origin         # ① 원격 상태 먼저 확인
```

② 결과에 따라 갈린다.

| `git ls-remote` 결과 | 할 일 |
|---|---|
| **아무것도 안 나옴** (빈 저장소, 2026-12-23 확인 시 이 상태) | `git push -u origin main` — 로컬 이력을 그대로 올린다. 비교할 main이 원격에 없어서 PR을 열 수 없으니 이때만 예외 |
| `refs/heads/main`이 이미 있음 (README 자동 생성 등) | 직접 push 금지. `git fetch origin` 후 내용을 확인하고, 로컬 작업을 브랜치로 올려 PR로 합친다. `--force`로 덮어쓰지 않는다 |

③ 첫 push 직후 바로 §5 보호 규칙을 켠다. 이후로는 예외 없음.
