# MCP 연동

현행 `packages/problem-bank-mcp`는 문제 검색·조회, 교구 레지스트리, 검토 요약, 교구 수정, 미리보기, 검증과 저장을 기존 JSON-RPC로 호출한다. Studio 시험 저장소는 MCP의 새 쓰기 경로로 연결하지 않았다.

후속 연결에서 기존 편집 검증과 receipt를 재사용하고 초안·Commit·제출 API에 동일한 권한과 예상 Revision 조건을 적용한다. 운영 DB 직접 쓰기, 관리자 승인, Release 배포는 일반 MCP 편집 권한 밖에 둔다.
