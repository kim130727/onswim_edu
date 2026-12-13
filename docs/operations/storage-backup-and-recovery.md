# 백업과 장애 복구

1. Studio 쓰기를 멈추고 기존 DB 백업, Studio 첨부 루트, B2_STATE_DIR/CONTENT, 공개 릴리스 목록과 해시를 같은 시점에 보관한다. Git만으로는 원격 참조를 복구할 수 없다. 백업에는 정답이 있어 공개 폴더를 사용하지 않는다.
2. hybrid에서 manage.py audit_content_storage --studio-db <복제본경로>로 참조와 목록을 비교한다. 로컬 PostgreSQL은 --studio-postgres를 쓴다. --verify-bytes는 전체 참조를 다운로드하므로 비용과 범위를 먼저 확인한다. Studio 리비전·초안·승인 및 Published 문제 객체가 대상이다. 자산, 인덱스, imports는 별도로 확인한다.
3. 누락·손상은 신뢰할 수 있는 백업과 원본 SHA-256으로 확인한다. 미참조 후보에는 다른 DB가 참조하는 객체도 있을 수 있다. 삭제는 자동으로 수행하지 않는다. 배포 실패 후 같은 버전으로 재시도하고 verified 비교가 실패하면 기존 파일을 덮어쓰지 않는다.
4. 학생 배포를 되돌릴 때 기존 build_studio_release --from-release로 이전 승인본을 새 build ID로 생성한다. 채점 DB와 이전 공개 권한을 대조하고 적용한 뒤 해당 빌드를 publish_content로 활성화한다. DB 적용과 객체 발행 사이에는 버전 불일치로 요청이 차단될 수 있어 별도 환경에서 전환을 검증한다.
5. B2 비활성화는 서버 STORAGE_BACKEND=local로 재시작한다. 이미 활성화된 배포는 Gateway가 로컬 객체 또는 같은 해시의 공개 승인 DB 데이터로 제공한다. 기존 API로 완전히 돌아갈 때는 VITE_CONTENT_GATEWAY 미설정 학생 빌드를 사용한다. 로컬 미러가 없는 서버에서 전환하기 전에 미러를 복원한다. 운영 DB를 과거 백업으로 통째로 교체하면 최신 학습 이력을 잃을 수 있어 피한다.
