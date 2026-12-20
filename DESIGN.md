# DESIGN.md — O2O Travel (가칭) 고객 웹

컨셉: **"한 화면에 한 가지 일"** — 토스류 핀테크 앱처럼 흰 바탕, 큰 굵은 제목, 회색 단계로 만든 위계, 파란색은 행동(CTA)과 선택 상태에만.
특정 회사의 로고·폰트·아이콘·고유 색을 복제하지 않는다. 폰트는 오픈 라이선스 Pretendard, 색은 자체 팔레트.
(Round 1의 A/B/C 시안은 폐기하고 이 화이트 톤 단일 사이트로 확정 — 원본은 `archive/round1-directions/`에 보관, 라우트 없음)
**화면 구조**는 국내 OTA의 익숙한 배치를 따른다: 헤더·검색 탭·아이콘 바로가기·앱 설치 배너는 trip.com, 자동 넘김 이벤트 배너는 마이리얼트립 구성 참고 (근거: [docs/03-ia-review.md §5](docs/03-ia-review.md)). 구조만 참고하고 그 회사의 시각 요소는 쓰지 않는다.
남은 작업: [docs/04-next-steps.md](docs/04-next-steps.md)

## 원칙
1. **한 화면 하나의 주인공** — 큰 제목(24–28px/700) + 핵심 행동 하나. 보조 정보는 회색으로 물러난다.
2. **테두리 대신 여백과 그룹** — 회색 바탕(`--bg-grouped`) 위 흰 라운드 섹션으로 묶는다.
3. **숫자는 크게, 단위는 작게** — 가격·적립금은 총액이 주인공. "세금·수수료 포함"을 항상 붙인다.
4. **움직임은 의미가 있을 때만** (Emil Kowalski 원칙: 자주 보는 것엔 애니메이션 없음·짧게, 드물게 보는 것만 즐거움) — 첫 방문 스플래시(탭 세션당 1회), 누름(scale .97), 등장(아래→위 8px + 페이드 + 2px 블러, 최대 6개까지 40ms 순차), 시트(아래에서 올라옴), 탭 인디케이터 슬라이드, 숫자 카운트업, 완료 체크 그리기. 모두 `prefers-reduced-motion`에서 꺼진다.
5. **하단 고정 CTA** — 모바일에서 주요 행동은 엄지 영역에 고정.

## 토큰 (`web/src/styles/tokens.css`)
| 그룹 | 토큰 | 값 |
|---|---|---|
| Brand | `--brand` / `--brand-strong` / `--brand-weak` | #2B6CF0 / #1F57CC / #EAF1FE |
| Text | `--text-strong` / `--text` / `--text-sub` / `--text-weak` | #17191C / #33383F / #6B727C / #8B929B |
| Surface | `--bg` / `--bg-grouped` / `--line` | #FFFFFF / #F3F5F7 / #E8EBEE |
| State | `--danger` / `--success` / `--warning` | #D93A3F / #14804A / #A35F00 |
| Radius | `--r-sm/md/lg/xl` | 8 / 12 / 16 / 22 |
| Type | 28/700 제목 · 20/700 섹션 · 17/600 강조 · 15/400 본문 · 13/400 보조 | Pretendard Variable |
| Motion | `--ease` cubic-bezier(.23,1,.32,1) (등장·피드백) · `--ease-drawer` cubic-bezier(.32,.72,0,1) (바텀시트) · `--dur-fast` 140ms · `--dur` 220ms · `--dur-slow` 360ms · hover는 `(hover: hover)` 기기에서만 |

## 컴포넌트 규칙
- **Button**: primary(파랑), secondary(브랜드 약한 배경), ghost. 높이 56/48/40. 누르면 scale .97.
- **ListRow**: 제목+보조 · 오른쪽 값/화살표. 행 전체가 탭 영역(최소 48px).
- **BottomSheet**: 네이티브 `<dialog>`(포커스 가두기·Esc 기본) + 아래에서 올라오는 애니메이션.
- **Tabs**: 밑줄 인디케이터가 선택 탭으로 미끄러진다.
- **Badge**: 상태는 색 + 글자(색만으로 구분하지 않음, WCAG 1.4.1).
- **Skeleton**: 실제 레이아웃과 같은 모양 + shimmer. 서버 스트리밍(Suspense) fallback으로 사용.

## 레이아웃·홈 규칙
- **AppBanner** (`layout/AppBanner`): 홈에만, 헤더 위 맨 위. 닫으면 `localStorage o2o.appbanner.off` → 다시 안 뜸(첫 페인트 전 인라인 스크립트로 깜빡임 방지).
- **AppHeader**: 1줄 = 로고 + 유틸(앱 · ₩ KRW·한국어(표시만) · 고객센터 · 예약 내역) + 로그인/회원가입(primary) 또는 프로필. 2줄 = 아이콘 카테고리 내비. 스크롤하면 아래 구분선이 생긴다(scroll-driven). 모바일은 하단 탭(BottomNav).
- **SearchCard**: 탭마다 아이콘+글자(숙소/항공권/기차/숙소+항공). 카드 안쪽 여백 없이 탭 바가 위에 붙는다. 1024px 미만에서 날짜 두 칸은 한 줄에 짝지어 배치.
- **QuickLinks**: 검색창 바로 아래 8개 아이콘 바로가기. 색은 `--tint`를 `color-mix`로 옅게 깐 원형 배경.
- **PromoCarousel**: 한 화면에 배너 1장(데스크톱 16:6 사진), 5초 자동 넘김. 마우스 올림·포커스·터치 중엔 멈춤 + **일시정지 버튼**(WCAG 2.2.2). `prefers-reduced-motion`이면 자동 넘김 없음. 데스크톱만 좌우 화살표, 카운터(1/3)는 배너 위.
- **소셜 로그인 버튼** (`auth/ProviderLogo`): 각 사 가이드대로 — 카카오 #FEE500·검정 심볼·글자 85% 검정·12px 라운드 "카카오 로그인" / 네이버 #03C75A "네이버 로그인"(공식 가이드 재확인 필요) / Google 흰 바탕·#747775 테두리·#1F1F1F 글자·4색 G 그대로 "Google 계정으로 로그인". 로고 변형 금지.
- **StayCard**: 지역·숙소명은 한 줄 말줄임, 카드 간 간격 동일. 그리드는 `minmax(0,1fr)`로 390px에서도 넘치지 않게.
- **Footer**: 고객센터 번호 → 3단 링크 → `<details>` 사업자 정보(통신판매업 등) → 법적 고지 한 줄.

## 접근성
WCAG 2.2 AA. 본문 대비 4.5:1 이상, 포커스 링 3px 브랜드색, 터치 영역 44px+, 아이콘 버튼 `aria-label`.
