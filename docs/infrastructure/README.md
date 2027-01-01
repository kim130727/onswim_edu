# 서버와 저장소

[전체 데이터 흐름](../architecture/README.md) · [DB 통합 기준](../architecture/database.md) · [Django 학습 API](backend.md) · [B2 저장 정책](../architecture/database.md#b2)

| 경로 | 데이터와 책임 |
| --- | --- |
| [Django 학습 서비스](../../src/modu_math_web/learning) | 문항 조회, 학습 권한, 제출과 채점, 학습 이력을 처리한다. |
| [문제은행](../../src/modu_math_web/problem_bank) | 문항, 초안, 리비전, 승인본과 릴리스의 관계를 관리한다. [로컬 Studio 저장소](../applications/studio/architecture.md)는 별도 시험 DB를 사용한다. |
| [객체 저장소](../../src/modu_math_web/problem_bank/object_storage.py) | 설정에 따라 로컬·B2·혼합 저장을 사용한다. DB의 버전과 객체 참조를 함께 확인한다. |
| [학생 앱 조회 방식](../architecture/database.md#inventory) | 정적 파일·Supabase·Django 경로와 학생용 번들의 차이를 확인한다. |
| [배포 워크플로](../../.github/workflows/publish-problem-bank.yml) | [문제은행 자동 반영](../operations/problem_bank_auto_publish.md)의 실행 조건과 대상을 정의한다. |

학생용 공개 데이터와 정답이 포함된 검토용 자료의 접근 권한을 분리한다. 문제가 생기면 [운영 절차](../operations/README.md)에 따라 활성 릴리스와 DB 참조를 확인한다.

**Unverified** — 실제 서비스별 활성 저장 방식, 도메인, 배포 버전은 코드만으로 확정할 수 없다. [이전 연동 기록](../archive/vercel_django_supabase.md)의 접속 결과는 당시 환경에 한정된다.
