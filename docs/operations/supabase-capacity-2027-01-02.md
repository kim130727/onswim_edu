# Supabase 용량 실측과 중복 DB 정리안

2027-01-02 · 원격 PostgreSQL 읽기 전용 조사 · 운영 변경 전 검토 자료

**목적은 중복되고 사용하지 않는 DB 데이터를 줄이는 것이다.** 학생용 본문(`published_problems`)은 외부(B2·R2)로 옮기지 않고 그대로 유지하며, D1 이전도 하지 않는다. 정리 대상은 **① 사용하지 않을 Django 테이블(`public.learning_problem`, 30.94MB)**과 **② 로컬 SQLite와 중복 보관 중인 원격 문제은행 데이터(`problem_bank.source_files`·`revisions`, 47.02MB)** 두 곳이다.

저장 정책은 [DB 아키텍처와 글로벌 문제은행](../architecture/database.md#storage)을 따른다. 이 보고서는 조사 시점의 수치, 코드 참조처 조사 결과, 안전한 정리 순서를 기록한다. 운영 DB 삭제·변경은 별도 관리자 승인 후 진행한다.

## 1. 어디에 얼마나 저장되어 있는가

1MB는 1,000,000바이트로 계산했다. [Supabase Free](https://supabase.com/pricing)의 프로젝트당 500MB를 비교 기준으로 사용했다. 실제 구독과 대시보드의 과금 수치는 미확인이다. 각 DB 저장 용량은 프로젝트별 한도와 비교하고, 월간 전송량(Egress)은 [한도 대응 가이드](supabase%20한도가%20됐을%20때%20대응방안.md)에 따라 조직 전체 합산 기준으로 따로 확인한다.

| 연결 대상 | DB 크기 | 500MB 대비 | 예상 여유 |
| --- | ---: | ---: | ---: |
| 운영·검토 | 68.14MB | 13.6% | 431.86MB |
| 문제은행·Studio | 61.31MB | 12.3% | 438.69MB |

현재 작업 환경의 운영과 검토 연결 대상은 같다. 두 DB 크기는 각각 68,138,675바이트와 61,314,739바이트다. 아래 표에는 주요 테이블만 포함했다. DB 전체에는 시스템 테이블과 다른 스키마도 포함된다.

| DB | 테이블 | 건수 | 인덱스 포함 크기 | 분류 및 확인 내용 |
| --- | --- | ---: | ---: | --- |
| 운영 | `public.learning_problem` | 343 | 30.94MB | **정리 대상(Django)**. 레이아웃 7.64MB, 렌더링 7.73MB |
| 운영 | `public.published_problems` | 466 | 18.06MB | **유지(학생 앱)**. 모두 활성 한국어 문항. 본문 16.75MB |
| 운영 | `public.problem_answer_keys` | 466 | 0.51MB | **유지(학생 앱 채점)**. 문항별 버전 일치는 별도 검사 필요 |
| 문제은행 | `problem_bank.source_files` | 2,088 | 29.53MB | **정리 대상(원격 중복)**. 원본 파일 바이트 필드 27.32MB |
| 문제은행 | `problem_bank.revisions` | 403 | 17.49MB | **정리 대상(원격 중복)**. 생성 결과 필드 16.33MB |
| 문제은행 | `problem_bank.problem_files` | 약 2,108 | 1.22MB | 문항과 파일 연결. 통계 추정치 |
| 문제은행 | `problem_bank.problems` | 370 | 0.41MB | 한국어 360행, 우크라이나어 10행 |

- 운영 DB의 `learning_problem`(30.94MB)은 전체의 **45.4%**다. 학생 앱 테이블(`published_problems` + `problem_answer_keys`)은 **18.57MB(500MB의 3.7%)**로, 외부 이전 없이 그대로 둬도 500MB 기준 약 10,000문항 이상 담을 여유가 있다.
- 문제은행 DB의 `source_files` + `revisions`(47.02MB)는 전체의 **76.7%**다.
- `pg_column_size()`는 TOAST 압축 후 크기를 반환할 수 있다. 테이블에서 행이나 컬럼을 지워도 `VACUUM FULL` 등 물리 회수 전에는 디스크 사용량이 즉시 줄지 않을 수 있다.
- 회원 관련 집계는 Supabase 인증 8건, Django 사용자 3건, 학생 프로필 2건이다. 풀이 기록은 학생 앱 15건, Django 23건이다. 계정과 시도의 중복 여부를 확인하지 않아 합산하지 않았다.

## 2. 중복·미사용 대상과 코드 참조처

### 대상 1. 운영 DB `public.learning_problem` (30.94MB)

`learning_problem`(343건)과 `published_problems`(466건)의 `(problem_id, language)` 교집합은 **342건**이다. 나머지 `published_problems` 단독 124건과 `learning_problem` 단독 1건의 출처는 정리 전에 확인한다.

코드베이스 기준 `learning_problem` 참조처는 다음과 같다.

| 위치 | 참조 여부 | 비고 |
| --- | --- | --- |
| [학생 앱(Supabase 모드)](../../apps/mobile/src/services/supabaseStudentApi.ts) | **미참조** | `published_problems`와 `problem_answer_keys`만 사용 |
| [검토 화면](../../apps/mobile/src/screens/TestReviewWorkspace.tsx) · [관리자 품질 API](../../apps/mobile/src/services/adminQualityApi.ts) | **미참조** | 검토 매니페스트 및 `published_problems`만 사용 |
| [학생 앱(Django API 모드)](../../apps/mobile/src/services/api.ts) | 참조 | `VITE_API_BASE_URL`로 Django 백엔드를 직접 연결할 때만 사용 |
| [출판 스크립트](../../scripts/publish_student_bundle.py) | 선택 참조 | `--include-learning-db` 옵션을 명시할 때만 조회. 오프라인 초안(`--source-dir`)만 출판할 때는 미참조 |
| 자동 반영 워크플로 (`publish-problem-bank.yml`) | 제거됨 | 2027-01-02 삭제 완료 (구형 15분 주기 Django 동기화) |

Django를 운영에서 사용하지 않는다면 자동 반영 워크플로를 끄고, 백업·단독 1건 확인 후 `learning_problem`을 정리해 운영 DB를 **68.14MB → 약 37MB** 수준으로 줄일 수 있다.

### 대상 2. 문제은행 DB `problem_bank.*` (61.31MB)

[로컬 조사](../architecture/database.md#inventory)의 로컬 SQLite(`data/problem-bank/master.sqlite`, 문항 368행·리비전 368행)와 원격 문제은행 DB(문항 370행·리비전 403행)에 원본과 산출물이 중복 보관되어 있다. 두 시점과 범위가 다르므로 차이만으로 누락 건수를 단정하지 않고 대조 후 정리한다.

코드베이스 기준 원격 `PROBLEM_BANK_DATABASE_URL` 참조처는 다음과 같다.

| 위치 | 참조 여부 | 비고 |
| --- | --- | --- |
| 학생 앱 · 검토 앱 | **미참조** | 원격 문제은행 DB에 직접 연결하지 않음 |
| [오프라인 MCP 작성기](../../scripts/offline_author.py) | **미참조** | 실행 시 `PROBLEM_BANK_DATABASE_URL`을 제거하고 로컬 파일/SQLite만 사용 |
| 자동 반영 워크플로 (`publish-problem-bank.yml`) | 제거됨 | 2027-01-02 삭제 완료 |
| [웹에디터·문제은행 뷰](../../src/modu_math_web/problem_bank/views.py) · [Studio 뷰](../../src/modu_math_web/editor/studio_views.py) · [compose.yaml](../../compose.yaml) | 조건부 참조 | `PROBLEM_BANK_DATABASE_URL`이 설정된 경우에만 원격 PG 사용. 비우면 로컬 SQLite(`MODU_PROBLEM_BANK_DB`)로 동작 |

### 유지 대상. `public.published_problems`와 채점

- 학생 앱은 `published_problems.public_content`(16.75MB)를 DB에서 바로 읽는다. 외부 이전 없이 그대로 유지한다.
- [출판 스크립트](../../scripts/publish_student_bundle.py)는 목록·본문과 정답(`problem_answer_keys`)을 별도 요청으로 저장한다. 현재 [채점 함수](../../supabase/functions/grade-practice/index.ts)는 요청의 `content_revision`과 `problem_answer_keys.revision`만 비교하며 `published_problems.revision`과의 교차 검증이나 `content_revision` 누락 차단은 하지 않으므로, 출판 후 버전 일치 검사를 유지한다.

## 3. 안전한 정리 순서

| 순서 | 작업 | 통과 조건 |
| --- | --- | --- |
| 1. 자동 동기화 차단 확인 | GitHub Actions 변수(`AUTO_PUBLISH_PROBLEMS=false` 또는 `STUDIO_APPROVED_RELEASE_ONLY=true`)와 배포된 앱의 실제 모드(Supabase 학생 모드 여부)를 확인한다. | `learning_problem`과 원격 `problem_bank`에 더 이상 자동 쓰기·읽기가 발생하지 않는다. |
| 2. 누락 대조 및 백업 | `learning_problem` 단독 1건과 원격 `problem_bank`(370행·403행) vs 로컬 SQLite(368행·368행)의 차이를 대조하고, 정리 대상 테이블 전체를 독립 백업한다. | 누락·불일치 자료가 모두 로컬/백업에 보존되고, 로컬 SQLite에서 다시 열기·재컴파일·채점이 정상 동작한다. |
| 3. 운영 DB 중복 정리 (승인 후) | 관리자 승인 후 `public.learning_problem` 및 미사용 Django 테이블을 정리하고 물리 공간을 회수한다. | 학생 앱 목록·상세 조회·채점(`published_problems`, `problem_answer_keys`, `student_practice_attempts`)이 정상 동작하고 운영 DB 크기가 감소한다. |
| 4. 원격 문제은행 정리 (승인 후) | 로컬 SQLite + 독립 백업 복원이 검증되면, 관리자 승인 후 원격 `problem_bank.source_files`·`revisions` 축소 또는 원격 문제은행 DB 중단을 실행한다. | 오프라인 MCP·로컬 웹에디터 저작과 `published_problems` 출판 흐름에 영향이 없다. |

**중단 기준** — 운영 학생 앱이 Django API(`/api/v1/...`)를 아직 호출 중이거나, `learning_problem` 단독 1건·원격 `problem_bank` 차이분의 원본이 로컬에 없으면 정리를 중단하고 먼저 백업·이관한다.

## 4. 재측정 및 대조 SQL

두 DB에 각각 읽기 전용으로 연결해 정리 전후 크기와 중복·버전 일치를 확인한다.

```sql
BEGIN READ ONLY;
SELECT pg_database_size(current_database()) AS database_bytes;
SELECT schemaname, relname, n_live_tup AS estimated_rows,
       pg_total_relation_size(relid) AS total_bytes
FROM pg_stat_user_tables
WHERE schemaname IN ('public', 'problem_bank', 'onswim_studio')
ORDER BY total_bytes DESC;
ROLLBACK;
```

운영 DB에서 `published_problems` 상태, `learning_problem` 단독 건, 정답 버전 일치를 확인한다.

```sql
BEGIN READ ONLY;
SELECT language, is_active, count(*) AS rows_total,
       count(public_content) AS with_body,
       sum(pg_column_size(public_content)) AS body_bytes
FROM public.published_problems GROUP BY language, is_active;

-- learning_problem에만 있고 published_problems에 없는 문항 확인
SELECT lp.id, lp.problem_id, lp.language
FROM public.learning_problem lp
LEFT JOIN public.published_problems pp
  ON pp.problem_id = lp.problem_id AND pp.language = lp.language
WHERE pp.problem_id IS NULL;

-- published_problems와 problem_answer_keys 버전 일치 확인
SELECT count(*) AS revision_mismatches
FROM public.published_problems p
FULL OUTER JOIN public.problem_answer_keys k
  ON k.problem_numeric_id = p.numeric_id
WHERE p.numeric_id IS NULL
   OR k.problem_numeric_id IS NULL
   OR p.revision IS DISTINCT FROM k.revision;
ROLLBACK;
```

문제은행 DB에서는 원격 원본·리비전 현황을 확인한다.

```sql
BEGIN READ ONLY;
SELECT count(*), sum(pg_column_size(bytes)) FROM problem_bank.source_files;
SELECT count(*), sum(pg_column_size(artifacts)) FROM problem_bank.revisions;
SELECT language, count(*) FROM problem_bank.problems GROUP BY language;
ROLLBACK;
```

이번 조사는 DB 집계와 저장소 코드에 한정했다. 실제 배포된 앱의 환경변수(Django API 사용 여부), GitHub Actions 변수 현재 값, 백업 복원 여부는 정리 전 별도로 확인한다.

## 5. 정리 실행 결과 (2027-01-02)

관리자 승인 후 로컬 백업 → 원격 차이분 로컬 SQLite 병합 → 운영 DB Django 테이블 정리 → 원격 문제은행 데이터 정리 순으로 실행했다.

### 전후 DB 용량 비교

| 연결 대상 | 정리 전 | 정리 후 | 절감량 | 500MB 대비 |
| --- | ---: | ---: | ---: | ---: |
| 운영·검토 | 68.14MB | **34.06MB** | -34.08MB (-50.0%) | 6.8% |
| 문제은행·Studio | 61.31MB | **12.52MB** | -48.79MB (-79.6%) | 2.5% |

### 실행 및 검증 내역

- **로컬 백업 (`.tmp/backups/2027-01-02/`, Git 미추적)**
  - `master-before-merge.sqlite`: 병합 전 로컬 SQLite 사본
  - `op-django-tables.json`: 운영 DB Django 36개 테이블 전체 (1,971행, 22.11MB)
  - `problem-bank-remote.json`: 원격 `problem_bank` 7개 테이블 전체 (5,289행, 76.87MB)
- **로컬 SQLite 병합 (`data/problem-bank/master.sqlite`)**
  - 원격 단독 2건(`G3-1002_s2`, `drafts/new_problem_20261210_120436`)과 원격 리비전이 더 높던 17건(누락 리비전 35건) 반영 완료 (`PRAGMA integrity_check=ok`, `foreign_key_check=0`, 총 494문항·529리비전)
- **운영 DB 정리**
  - 비-Django 테이블에서의 외래 키 참조 0건 확인 후 미사용 Django 36개 테이블 삭제 (`DROP TABLE ... CASCADE`)
  - 학생 앱·검토 테이블 12개 정상 보존 확인: `published_problems` 466건, `problem_answer_keys` 466건(버전 불일치 0건), `student_practice_attempts` 15건, `student_profiles`, `review_*` 8개 테이블
- **원격 문제은행 DB 정리**
  - 외부 스키마 외래 키 참조 0건 확인 후 `problem_bank` 7개 테이블 비움 (`TRUNCATE ... RESTART IDENTITY CASCADE`)
  - `onswim_studio` 스키마(`studio_approvals` 51건 등) 보존 확인
- **워크플로 정리**
  - 구형 15분 주기 자동 동기화 워크플로(`.github/workflows/publish-problem-bank.yml`) 삭제 완료 (테스트 참조 0건 확인)
  - GitHub 저장소 `Settings → Secrets and variables → Actions → Variables`의 `STUDIO_APPROVED_RELEASE_ONLY` 변수는 푸시 후 삭제 가능

