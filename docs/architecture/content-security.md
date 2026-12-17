# 공개 경계

인증은 서버 환경변수만 사용한다. [B2 인증 v4](https://www.backblaze.com/apidocs/b2-authorize-account)의 단일 버킷 범위와 Private 상태를 확인하고 공식 HTTPS S3 주소만 사용한다. 인증 결과는 최대 5분 단위로 재사용한다. 키 교체·버킷 정책 변경 때 프로세스를 재시작한다. DEBUG와 SDK 디버그 로깅은 운영에서 끈다.

학생 경로는 공개·published·승인 ID와 해시·활성 배포·현재 리비전이 모두 일치할 때만 열린다. 클래스와 비공개 자료는 기존 인증 API를 쓴다. 원본 DSL, 검토용 정답 파일이나 전체 serializer를 복사하지 않는다. student_problem과 freeze_images를 사용하고 작성자명을 제외하며 금지 필드를 재귀 검사한다. 자유 텍스트·이미지 자체에 답을 써둔 경우는 사람의 검토가 필수다.

MCP는 기존 studio_stage_layout, studio_preview_draft, studio_commit_draft, studio_submit_revision, studio_compare_revision에 studio_get_revision을 추가했다. 기존 교구 레지스트리와 인증·제출 API를 통과한다. MCP에 키·버킷·승인·배포 도구를 제공하지 않는다. 임의 도형 조합으로 표를 흉내 내는 모든 경우를 자동 판정하지는 않는다.

기존 review 빌드에는 정답이 있다. 해당 파일은 학생 호스트로 배포하지 말고 기존 접근 제어를 유지한다. 기존 정적 호스트나 이미 다운로드된 사본은 Gateway에서 회수할 수 없다.
