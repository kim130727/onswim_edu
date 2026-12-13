# 리비전과 복원

기존 Studio 전용 make_delta/apply_delta 형식을 유지한다. 최초 전체 스냅샷, 이후 패치, 패치가 전체 이상이거나 체크포인트 간격에 도달하면 전체 JSON을 저장한다. 기존 depth 0~4 제약에 맞춰 기본 간격은 5다. 승인 때 전체를 다시 만들어 SHA-256으로 검증한다. 학생에게 패치를 보내지 않는다.

초안 expected_version과 approved_base_id를 검사하고 승인 시 expected_approved와 제출 상태 및 본인 승인 금지를 검사한다. PostgreSQL은 문항별 advisory lock, SQLite는 BEGIN IMMEDIATE를 사용한다. 원격 PUT과 확인 GET이 잠금 시간에 포함되므로 다중 편집 성능 확인 전 운영 전환을 보류한다.

새 참조는 object:v1: 뒤에 key, sha256, size를 기록한다. JSON 자체의 해시와 원격 패치 바이트 해시를 별도로 검증한다. DB 커밋이 실패한 객체는 그대로 남고 재시도 시 내용이 같은 파일은 재사용한다. 지운 초안의 과거 객체도 감사 후보로 나타날 수 있다. 승인과 배포는 독립 작업이다. 과거 공개 버전 복구 시 채점 DB도 같은 리비전으로 되돌려야 한다.
