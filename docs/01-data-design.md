# 01. 데이터 설계 — ERD · 암호화 · 로그/감사

> 확정 스택: **Kotlin + Spring Boot 3 · PostgreSQL 17 · Temporal · 토스페이먼츠 · Keycloak · 모듈러 모놀리스**
> DDL: [`db/bootstrap/00_roles.sql`](../db/bootstrap/00_roles.sql), [`db/migration/V1~V8`](../db/migration/) (Flyway)

---

## 1. 모듈과 테이블 한눈에

| 모듈 | 테이블 | 쉬운 설명 |
|---|---|---|
| IAM | `tenant` `app_user` `user_role` `crypto_key` | 입점사, 회원, 권한, 암호키 목록 |
| 카탈로그 | `property` `room_type` `room` `rate_plan` `daily_rate` | 숙소 → 객실타입 → 호실, 날짜별 요금 |
| 인벤토리·PMS | `room_inventory` `channel_allocation` `inventory_hold` `inventory_movement` `room_assignment` | 날짜별 재고, 채널 할당, 임시점유, 재고 장부, 호실 배정 |
| 채널매니저 | `channel` `channel_connection` `channel_room_mapping` `channel_sync_job` `channel_message_log` `external_reservation` | 외부 OTA 연결·매핑·동기화 작업·원문 로그 |
| 예약 | `booking` `booking_contact` `booking_stay` `booking_stay_guest` `booking_status_history` `idempotency_record` | 예약 묶음, 예약자, 숙박 항목, 투숙객, 상태이력 |
| 항공·공급사 | `flight_order` `flight_segment` `flight_passenger` `supplier_stay_order` | Duffel 항공, Hotelbeds 도매 숙소 |
| 결제 | `payment` `payment_transaction` `pg_webhook_event` | 결제, 승인/취소 내역, PG 웹훅 |
| 회계·정산 | `ledger_account` `journal_entry` `journal_line` `settlement` `settlement_item` `payout` `partner_payout_account` `pg_settlement_record` `reconciliation_result` `tax_invoice` | 복식부기, 입점사 정산·지급, PG 대사, 세금계산서 |
| 알림·개인정보 | `outbox_event` `email_message` `consent_record` `privacy_request` | 이벤트 발행함, 메일, 동의이력, 정보주체 요청 |
| 감사(audit) | `audit_log` `pii_access_log` `auth_event_log` `access_grant_log` `audit_seal` `retention_policy` | 보안감사, 개인정보 접속기록, 인증, 권한변경, 위변조 봉인 |

## 2. ERD

### 2.1 예약·재고 핵심
```mermaid
erDiagram
  tenant ||--o{ property : owns
  property ||--o{ room_type : has
  property ||--o{ rate_plan : has
  room_type ||--o{ room : "호실"
  room_type ||--o{ daily_rate : priced
  rate_plan ||--o{ daily_rate : priced
  room_type ||--o{ room_inventory : "1 row / night"
  room_inventory ||--o{ channel_allocation : "per channel"
  channel ||--o{ channel_allocation : ""
  room_type ||--o{ inventory_hold : ""
  room_type ||--o{ inventory_movement : ledger

  app_user ||--o{ booking : books
  booking ||--|| booking_contact : "예약자"
  booking ||--o{ booking_stay : contains
  booking_stay ||--|| booking_stay_guest : "투숙객"
  booking_stay ||--o{ room_assignment : "호실 배정"
  room ||--o{ room_assignment : ""
  booking_stay ||--o{ inventory_hold : ""
  booking ||--o{ flight_order : contains
  flight_order ||--o{ flight_segment : ""
  booking ||--o{ flight_passenger : ""
  booking ||--o{ supplier_stay_order : "Hotelbeds"
  booking ||--o{ booking_status_history : ""
```

### 2.2 채널매니저
```mermaid
erDiagram
  property ||--o{ channel_connection : "연결"
  channel ||--o{ channel_connection : ""
  channel_connection ||--o{ channel_room_mapping : ""
  channel_connection ||--o{ channel_sync_job : ""
  channel_connection ||--o{ channel_message_log : "원문(암호화)"
  channel_connection ||--o{ external_reservation : ""
  external_reservation }o--o| booking_stay : "적용"
```

### 2.3 결제·회계
```mermaid
erDiagram
  booking ||--o{ payment : ""
  payment ||--o{ payment_transaction : "승인/취소"
  pg_settlement_record ||--o| reconciliation_result : "대사"
  payment_transaction ||--o| reconciliation_result : ""
  journal_entry ||--|{ journal_line : "차변=대변"
  ledger_account ||--o{ journal_line : ""
  tenant ||--o{ settlement : ""
  settlement ||--|{ settlement_item : ""
  booking_stay ||--o| settlement_item : ""
  settlement ||--o| payout : ""
  partner_payout_account ||--o{ payout : ""
  settlement ||--o{ tax_invoice : ""
```

### 2.4 데이터가 DB 레벨에서 보장하는 규칙
| 규칙 | 장치 |
|---|---|
| 오버부킹 불가 | `room_inventory` CHECK `sold + held + out_of_order <= total_rooms` |
| 한 호실 같은 날 이중배정 불가 | `room_assignment` EXCLUDE gist (room, daterange) |
| 다른 입점사 데이터 참조 불가 | 자식 FK를 `(tenant_id, id)` 복합키로 — 잘못된 id가 와도 거부 |
| 장부 차대변 불일치 불가 | `journal_line` 지연 제약 트리거(커밋 시 검사) |
| 정산 산식 위반 불가 | `settlement` CHECK `net = gross − 수수료 − 수수료VAT + 조정` |
| 지급 1인 처리 불가 | `payout` CHECK `requested_by <> approved_by` (4-eyes) |
| 카드번호 저장 불가 | `payment.card_number_masked` 7자리 이상 연속 숫자 금지 |
| 이력·장부·로그 수정/삭제 불가 | append-only 트리거 + 권한 회수 |
| 탈퇴·파기 후 PII 잔존 불가 | `status/purged_at` ↔ PII 컬럼 NULL CHECK |

---

## 3. 개인·민감정보 암호화

### 3.1 방식 — 애플리케이션 레벨 봉투 암호화(Envelope Encryption)
```
KMS(마스터키 KEK) ──wrap──▶ DEK(데이터키, 용도별) ──AES-256-GCM──▶ 컬럼 암호문(bytea)
```
- **DEK는 용도별 분리**: `PII` / `PASSPORT` / `FINANCIAL` / `BLIND_INDEX` / `PAYLOAD`. 하나가 유출돼도 피해 범위가 제한됨.
- DB에는 **KMS로 감싼(wrapped) DEK만** 저장(`crypto_key`). 평문 키는 앱 메모리에만 존재 → DB 덤프가 유출돼도 복호화 불가.
- 암호문 포맷: `[버전1B][key_id 2B][nonce 12B][암호문][tag 16B]`, nonce는 매번 CSPRNG 96bit.
- **AAD = `테이블.컬럼:행ID`** — 암호문을 다른 행에 복사해 붙여넣는 공격 차단.
- 키 교체: 새 DEK를 ACTIVE로, 이전 키는 DECRYPT_ONLY → 재암호화 배치 완료 후 RETIRED. 연 1회 + 사고 시 즉시.
- 전송 구간: TLS 1.3(외부), 앱↔DB `sslmode=verify-full`. 저장 매체: RDS/EBS KMS 암호화(이중 보호).

### 3.2 항목별 알고리즘
| 데이터 | 법적 구분 | 처리 | 알고리즘 | 검색 |
|---|---|---|---|---|
| 비밀번호 | 인증정보 — 일방향 암호화 의무 | Keycloak 저장 | **Argon2id** (m=19MiB, t=2, p=1 이상). 심사에서 KISA 목록 요구 시 PBKDF2-HMAC-SHA256(600k회) | — |
| **여권번호**·만료일 | **고유식별정보** — 암호화 의무 | `PASSPORT` 전용 키 | **AES-256-GCM** (공공 요건 시 ARIA-256-GCM) | 불가(뒤 3자리 마스킹만) |
| 정산 계좌번호·예금주 | 계좌번호 — 암호화 의무 | `FINANCIAL` 키 | AES-256-GCM | 불가 |
| 카드번호 | 신용카드번호 — 암호화 의무 | **저장 안 함** (PG 토큰화, 마스킹값만) | — | — |
| 이메일·휴대폰 | 일반 개인정보 | `PII` 키 | AES-256-GCM | **블라인드 인덱스** HMAC-SHA256(정규화 값) |
| 이름·생년월일 | 일반 개인정보 | `PII` 키 | AES-256-GCM | 불가(마스킹 표시) |
| 투숙 요청사항(자유기재) | 건강정보 등 민감정보가 섞일 수 있음 | `PII` 키 | AES-256-GCM | 불가 |
| 항공 예약번호(PNR) | 성(姓)만 알면 예약 조회·변경 가능 | `PII` 키 | AES-256-GCM | 불가 |
| 채널 원문·PG 웹훅 원문 | PII 포함 가능 | `PAYLOAD` 키 | AES-256-GCM + SHA-256 무결성 해시 | 불가 |
| 채널 API 비밀키 | 자격증명 | **DB 저장 안 함** — Vault/Secrets Manager 참조(`secret_ref`) | — | — |
| 리프레시·재설정 토큰 | 자격증명 | Keycloak | 고엔트로피 토큰 → SHA-256 해시 | — |
| 사업자등록번호 | 국세청 공개조회 정보 | 평문(형식 CHECK) | — | — |

**블라인드 인덱스**란? 암호문끼리는 비교가 안 되니까, 이메일을 소문자·공백제거로 정규화한 뒤 별도 비밀키로 HMAC을 계산해 저장하는 방식이에요. "이 이메일로 가입한 사람 있나?" 같은 **완전일치 검색만** 가능하고, 해시만 봐서는 원문을 알 수 없어요.

### 3.3 Kotlin 구현 가이드
- JCE `Cipher.getInstance("AES/GCM/NoPadding")`, 키는 AWS KMS `GenerateDataKey`(로컬은 Vault Transit).
- JPA `AttributeConverter`로 `*_enc` 컬럼 자동 암복호화 → **AAD에 행 ID가 필요하므로 엔티티 저장 전 UUIDv7을 앱에서 발급**.
- 복호화 접근은 `PiiReader` 한 곳으로만 → 호출 시 `audit.pii_access_log` 기록을 강제(개인정보취급자 접근).
- 로그 출력에 PII 금지: Logback 마스킹 필터 + `toString()`에서 암호 필드 제외.

---

## 4. 로그 · 보안 감사

| 테이블 | 내용 | 보관 | 근거 |
|---|---|---|---|
| `audit.audit_log` | 누가·언제·무엇을·결과 (예약취소, 요금변경, 정산확정 등), 변경 diff(PII는 `[REDACTED]`) | 3년 | 내부 보안정책 |
| `audit.pii_access_log` | **개인정보 접속기록**: 계정·일시·접속지 IP·정보주체·수행업무, 다운로드 시 **사유 필수** | 2년 | 안전성 확보조치 기준 제8조(고유식별정보 처리 시 2년) |
| `audit.auth_event_log` | 로그인 성공/실패, MFA, 잠금, 토큰 폐기 (Keycloak 이벤트 수집) | 2년 | 같은 기준 제8조 |
| `audit.access_grant_log` | 권한 부여·변경·말소 | 3년 | 같은 기준 제5조 |
| `app.channel_message_log` | 채널 원문(암호화) | 90일 | PII 최소 보관 |
| 업무 이력 | `inventory_movement` `booking_status_history` `payment_transaction` `journal_*` `consent_record` | 5년 | 전자상거래법(계약·결제 기록) |
| 애플리케이션 로그 | 요청/에러/트레이스 → Loki·Tempo (DB 아님), PII 마스킹 | 30~90일 | 운영 |

**위변조 방지 3중 장치**
1. **권한**: 앱 역할은 감사 테이블에 *컬럼 단위 INSERT만* — id·시각·해시를 직접 넣을 수 없어 시간 조작이나 수정·삭제가 불가능해요.
2. **트리거**: UPDATE/DELETE 시도 즉시 예외(소유자도 차단). 행마다 `row_hash = SHA-256(행 전체)`.
3. **해시 체인 봉인**: 워커가 5분 지난 행을 id 순으로 묶어 `audit_seal`에 이전 봉인 해시와 연결하고, 그 봉인을 **S3 Object Lock(WORM)** 에 복사해요. DB 관리자가 로그를 조작해도 외부 봉인과 맞지 않아 드러나요.

**운영 규칙**: 월 1회 파티션 생성(`ensure_monthly_partitions`), 보존기간 지난 파티션 삭제(`apply_retention`, 최소 90일 하한). DEFAULT 파티션에 행이 쌓이면 경보. 접속기록 점검 주기와 이상행위 기준(예: 1시간 내 1,000건 조회, 업무시간 외 다운로드)은 내부관리계획에 정의.

---

## 5. 멀티테넌시 · 접근통제

| DB 역할 | 누가 | 볼 수 있는 것 |
|---|---|---|
| `o2o_customer_api` | 고객 앱 | 공개 카탈로그 + **본인** 예약·결제·동의 (`app.user_id`) |
| `o2o_partner_api` | 입점사 | **자기 테넌트** 데이터만 (`app.tenant_id`). 항공·여권·결제·회계 원장은 아예 권한 없음 |
| `o2o_admin_api` | 본사 운영 | 전체 조회. 결제 상태·금액·키는 직접 쓰기 불가 |
| `o2o_worker` | 사가·동기화·정산·파기 배치 | 시스템 처리 전체 |
| `o2o_auditor` | 보안담당자 | audit 스키마 읽기 전용 |
| `o2o_migrator` | 배포(Flyway) | 스키마 소유자, 앱은 사용 안 함 |

- 컨텍스트(`SET LOCAL app.tenant_id/user_id`)는 **검증된 JWT에서만** 설정, 미설정이면 0건(fail-closed).
- 입점사는 투숙객 이름·전화만 받고(제3자 제공 동의), 숙박 상태는 **확정된 예약만** 체크인·아웃·노쇼로 변경 가능(RESTRICTIVE 정책 + 상태 전이 트리거).
- **돈은 시스템만 정한다:** 고객이 만드는 예약은 금액이 비어 있고(NULL, 컬럼 권한 없음) worker가 요금표로 계산한다. 관리자도 분개를 직접 쓰지 못한다(수동 조정은 2인 승인 후 worker).
- 입점사 정산 계좌는 등록만 가능하고 비활성으로 시작, 인증(`verified_at`) 없이는 활성 불가.
- 권한(`user_role`): 관리자는 본인 대상·고위 권한(ADMIN·FINANCE·SECURITY) 부여 불가. 모든 부여·회수는 DB 트리거가 `audit.access_grant_log`에 기록하며 `app.grant_reason`이 없으면 거부.
- 멱등키(`idempotency_record`)도 RLS: 각 API는 자기 사용자 scope만 본다.
- Keycloak: 입점사·관리자 **MFA 필수**, 5회 실패 시 잠금, 유휴 세션 30분 만료, 관리자 콘솔 IP 제한.

## 6. 개인정보 생애주기
| 이벤트 | 처리 |
|---|---|
| 가입·예약 | 필수/선택 동의 분리 저장(`consent_record`), 여권은 **고유식별정보 별도 동의**, Duffel(영국) 전송은 **국외이전 고지·동의** |
| 여행 종료 + 30일 | 여권·생년월일·탑승객 이름 파기(`flight_passenger.purge_after`) |
| 탈퇴 | `app_user` PII 즉시 삭제. 계약·결제 기록용 `booking_contact`는 분리 보관 5년 후 파기 |
| 메일 로그 | 1년 후 수신자 주소 파기 |
| 정보주체 요청 | `privacy_request`, 10일 내 처리 기한 관리 |

## 7. 남은 위험 (설계상 인지·수용)
- RLS 컨텍스트는 세션 변수라서, SQL 인젝션이 생기면 우회될 수 있어요 → JPA 파라미터 바인딩만 허용하고, 네이티브 쿼리는 문자열 결합을 정적분석(Semgrep)으로 차단해요.
- Keycloak DB에는 로그인 이메일이 평문으로 남아요 → 별도 인스턴스·저장소 암호화·네트워크 격리로 대응해요.
- 블라인드 인덱스 키를 교체하면 전체 재색인이 필요해요(배치 작업).
- `admin_api`는 전체 행 조회가 가능해요 → 앱 레벨 역할(CS/재무/보안)로 화면·필드 접근을 나누고, 모든 PII 복호화를 기록해요.
