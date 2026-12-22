# 로컬 PostgreSQL (개발용)

내 컴퓨터 안에 진짜 DB를 하나 띄워 두고, `db/bootstrap` → `db/migration/V*.sql`을 순서대로 적용합니다.
Supabase(클라우드)와 같은 SQL을 쓰기 때문에, 여기서 먼저 시험하고 클라우드에 올리면 됩니다.

| 항목 | 값 |
|---|---|
| 주소 | `127.0.0.1:54329` (내 컴퓨터에서만 접속 가능) |
| DB 이름 | `o2o` |
| 데이터 폴더 | `~/.local/share/o2o-booking/pgdata` (저장소 밖, 커밋 안 됨) |
| 서버 | PostgreSQL 17 (`~/.local/opt/postgresql-17`) |
| 접속 프로그램 psql | `~/.local/opt/pgclient/pgserver/pginstall/bin/psql` (없으면 PATH의 `psql`) |

## 명령

```bash
db/local/pg.sh up        # 처음: 폴더 만들기 + 켜기 + 마이그레이션 (여러 번 해도 안전)
db/local/pg.sh start     # 컴퓨터 재시작 후 켜기
db/local/pg.sh stop      # 끄기
db/local/pg.sh status    # 켜져 있는지 확인
db/local/pg.sh migrate   # 새 V9__*.sql 등을 추가했을 때 — 안 한 것만 적용
db/local/pg.sh psql      # postgres(관리자)로 접속
db/local/pg.sh psql o2o_customer_api   # 고객 API 역할로 접속 (RLS 시험용)
db/local/pg.sh reset     # 전부 지우고 다시 (y 확인 후)
```

적용 기록은 `public.local_migration` 표에 남습니다 (Flyway 기록표와 같은 역할. 백엔드가 생기면 Flyway로 바꿉니다).

## 주의

- 비밀번호 없이(trust) 접속됩니다. `127.0.0.1`에서만 열려 있고 가짜 데이터만 넣는다는 전제입니다. 다른 사람과 같이 쓰거나 외부에 열 때는 비밀번호(scram) 방식으로 바꿔야 합니다.
- 이미 적용한 `V*.sql`은 고치지 말고 새 번호 파일을 추가하세요 ([05 문서](../../docs/05-github-workflow.md)).
- 포트를 바꾸려면 `PGPORT=5432 db/local/pg.sh start`처럼 앞에 붙이면 됩니다.
