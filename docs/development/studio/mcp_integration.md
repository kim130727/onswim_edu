# MCP 연동

기존 `packages/problem-bank-mcp`의 문제 검색·교구 레지스트리·기존 검토 조회 도구를 유지한다. `MODU_STUDIO_API`에 루프백 Studio API 주소를, `MODU_STUDIO_TOKEN_FILE`에 배정된 비관리자 교사의 토큰 파일 경로를 지정하면 Studio 도구가 추가된다. 토큰 파일은 로컬 런타임에 보관한다.

Studio MCP는 개인 초안 조회, 레이아웃 변경 저장, 학생 미리보기, 확정, 이력 조회, 비교, 검토 요청에 기존 에디터와 같은 권한 검사와 예상 버전 검사를 사용한다. Studio를 사용하는 경우 기존 MCP의 직접 시험 리비전 저장 대신 Studio 초안을 사용한다. 도구 목록에는 관리자 승인이나 배포가 없다. `npm --prefix packages/problem-bank-mcp test`로 표준입출력 연동을 확인한다.
