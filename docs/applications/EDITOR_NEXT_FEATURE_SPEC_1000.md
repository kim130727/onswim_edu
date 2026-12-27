# 온쉼에듀 웹 에디터(`editor_next`) 1,000개 개발 기능 명세서 v1.0

- 작성일: 2026-12-27
- 기준 기술명세: [editor-next-spec.md](editor-next-spec.md) (v1.0, `ED-01`~`ED-10` 전수 검증)
- 원본 PNG 근거 카탈로그: [EDITOR_NEXT_PNG_EVIDENCE.md](EDITOR_NEXT_PNG_EVIDENCE.md) (`examples/problems/ko/` 실제 PNG **40건** 직접 검토)
- 기계 판독 레지스트리: [EDITOR_NEXT_FEATURE_REGISTRY.json](EDITOR_NEXT_FEATURE_REGISTRY.json) (총 1,000건, 항목별 개별 상태)

## 1. 기술명세 v1.0 + 실제 PNG 40건 기반 개발 우선순위 요약

실제 `examples/problems/ko/` 원본 PNG 40건(초3~고1)과 기존 120벌 번들(문서 전용 30.8%, 문서+그래픽 혼합 69.2%)을 `editor-next-spec.md` v1.0과 대조해 도출한 핵심 개발 과제입니다.

1. **GAP-5 (`ProblemAuthorSpec` 4대 누락 슬롯)**: `S3_중등_2_002187`(윷가락 삽화 → `image`), `S3_초등_4_007769`·`S3_초등_6_002782`(자료 표 → `table`), `P3_1_01_00040_02135`·`S3_elem_3_008540`(세로셈 받아올림·부분곱 → `vertical_arithmetic`), `S3_중등_1_000706`(사분원 음영 → `path`)를 선언형 스펙과 Konva `EditorShape`에 직결.
2. **GAP-1~GAP-4 (저장 보호·부분 저장·경고)**: Studio `author`의 수동 편집 보호(`ED-10` 통과 완료 + 생략 정책 결정), 로컬 DSL vs `editor_overrides.json` 유효 layout 기준 명시, `compile_layout_patches` 미존재 `delete`·중복 `add` 경고, `layout`→정답→튜터 부분 저장 결과 표시 및 재시도.
3. **PNG 특화 응답·블록 확장**: 인라인 괄호 선택(`S3_elem_3_008745`, `S3_초등_4_007974`, `S3_초등_4_007711`), 시각 선택지(`S3_초등_3_009171`, `S3_초등_4_007359`, `S3_초등_5_010000`, `S3_중등_1_000727`), 말풍선 내 빈칸(`S3_초등_6_002817`), 복합 정답(`S3_고등_1_006843`), `<보기>` 2열 박스(`S3_고등_1_006619`).
4. **GAP-6·GAP-9·GAP-10 해결 반영**: `studio_stage_layout` `layer` op 추가, US 자판 `Ctrl/Cmd+Shift+]`·`[` 단축키 수정, 1,000개 기능의 **항목별 개별 구현·검증 상태** 분리 완료.

## 2. 1,000개 기능 현황 요약 (항목별 개별 산출)

- **총 기능 수**: 1,000개 (고유 ID 1,000개, 고유 명칭 1,000개)
- **구현 상태**: `implemented` 93 / `partial` 18 / `unimplemented` 889
- **검증 상태**: `PASS` 93 / `NOT_CHECKED` 907 (실행 테스트 직접 연결 항목만 `PASS`)
- **근거 상태**: 테스트 검증(`verified_test`) 93 / PNG 직접 관찰(`source_observed`) 720 / 명세 도출(`spec_derived`) 187

| 코드 | 영역 | 기능 수 | PASS | Partial | PNG·테스트 근거 |
|---|---|---:|---:|---:|---:|
| `MCP` | MCP 3경로 및 ProblemAuthorSpec 확장 | 100 | 14 | 0 | 100 |
| `API` | 저장 API·충돌 방지·부분 저장 복구 | 80 | 10 | 0 | 60 |
| `SHP` | Konva EditorShape 11종 및 도형·수식 편집 | 120 | 2 | 0 | 120 |
| `WDG` | 수학 교구 위젯 및 작성 모달 | 150 | 3 | 2 | 140 |
| `DOC` | 문서 흐름·<보기>·소문항·표·말풍선 블록 | 100 | 7 | 0 | 100 |
| `PCH` | 패치·오버라이드·경계 계약 | 100 | 22 | 5 | 71 |
| `EDT` | 편집기 조작·단축키·레이어·읽기순서·Undo | 90 | 0 | 11 | 50 |
| `ANS` | 정답 6종·공간 슬롯·학생 미리보기 채점 | 90 | 2 | 0 | 70 |
| `REV` | 원본 PNG 대조·검토·반응형·다국어·접근성 | 80 | 4 | 0 | 50 |
| `QA` | 합격 기준(ED-01~ED-10)·회귀 검증·감사·호환성 | 90 | 29 | 0 | 52 |

## 3. [MCP] MCP 3경로 및 ProblemAuthorSpec 확장 (100개)

### 오프라인 MCP 경로(author_offline_problem) (10개 · 명세 2. 구성과 데이터 흐름 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-001` | 원본 PNG 인덱스 고속 조회(find_source_by_id) | 15,204건 SQLite 인덱스에서 문항 ID로 원본 PNG 상대 경로 반환 | `ED-01` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-002` | 문항 컨텍스트 일괄 제공(get_problem_context) | 원본 PNG, authoring 가이드, 계약 규칙을 단일 호출로 반환 | `ED-01` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-003` | 오프라인 초안 단건 작성(author_offline_problem) | ProblemAuthorSpec 컴파일·채점 확인·렌더링·저장·재열기 일괄 수행 | `ED-01` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-004` | 오프라인 초안 검증(validate_offline_problem) | 직접 수정한 초안의 DSL·레이아웃·채점·미리보기 재검증 | `ED-01` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-005` | 배치 작성 파이프라인(batch_author_problems) | start/submit/skip/next/report/retry 상태 머신으로 대량 저작 | `ED-01` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-006` | 오프라인 초안 단일 최신본 유지 | drafts/offline/문항ID 경로에 이전 버전 폴더 누적 없이 최신본 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-007` | 오프라인 재작성 시 수동 override 경고 | problem.editor_overrides.json 존재 시 덮어쓰기 전 경고 및 호환 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-008` | 오프라인 환경 자가 진단(get_offline_status) | Studio 인증이나 RPC 포트 없이 로컬 파이프라인 상태 진단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-009` | 미리보기 PNG·에디터 URL 동시 반환 | 작성 직후 원본 PNG와 대조할 preview 이미지와 로컬 에디터 경로 제공 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_002777 |
| `MCP-010` | 오프라인 초안 운영 배포 자동 격리 | 오프라인 초안이 검토 제출·운영 배포 대상에 자동 포함되지 않도록 차단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_002777 |

### Studio MCP 경로(studio_author_* / stage_layout) (10개 · 명세 2. 구성과 데이터 흐름 · GAP-6)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-011` | Studio 초안 작성(studio_author_draft) | ProblemAuthorSpec을 컴파일해 /api/editor/studio/ 초안에 저장 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-012` | Studio 리비전 원클릭 저장(studio_author_revision) | expected_revision·expected_digest 검증 후 새 리비전 생성 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-013` | Studio 배치 패치 스테이징(studio_stage_layout) | add/update/delete/group/ungroup/layer 6종 op를 초안에 적용 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-014` | Studio layer op 앞뒤 순서 제어 | MCP에서 그래픽 요소의 z-order(front/forward/back/backward) 변경 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-015` | Studio 패치 요청당 200개 한도 검증 | 200개 초과 패치 요청을 스키마 검증 단계에서 사전 차단 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-016` | Studio 승인·게시 문항 보호 가드 | 승인·게시된 문항에 대한 무단 리비전 덮어쓰기 차단 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-017` | Studio 수동 편집 초안 expected_version 검증 | 수동 편집으로 증가한 version과 불일치 시 409 Conflict 반환 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-018` | Studio MCP 교사 권한 범위 격리 | 교사 토큰 도구 목록에서 승인/게시 도구를 노출하지 않음 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-019` | Studio MCP 스키마 strict 검증 | 미정의 필드나 잘못된 op 타입을 전송 전 Zod strict로 차단 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `MCP-020` | Studio 자동 점수(draft_score) 반환 | 작성 직후 자동 계약 점수와 개선 필요 항목을 응답에 포함 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |

### Trial MCP 경로(update_component / save_problem) (10개 · 명세 3. API 계약 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-021` | Trial 로컬 주소·Bearer 토큰 인증 제한 | 127.0.0.1/localhost와 유효 Bearer 토큰만 허용 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-022` | Trial 허용 속성 화이트리스트(6종) | x, y, width, height, font_size, text만 수정 허용 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-023` | Trial preview_changes 영수증(receipt) 발급 | 변경 미리보기 결과에 무결성 receipt 토큰 발급 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-024` | Trial save_problem 영수증 대조 저장 | 유효 receipt 없이 직접 save_problem 호출 차단 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-025` | Studio 설정 시 Trial 저장 차단 | Studio 환경이 활성화된 경우 Trial 경로의 직접 쓰기 거부 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-026` | Trial 문제은행 RPC 경로 연동 | problem-bank/rpc/ 엔드포인트로 기존 문항 위치·크기·글자만 반영 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-027` | Trial 정답·의미 필드 변경 차단 | Trial 경로에서 answer, semantic, solvable 수정 원천 차단 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-028` | Trial 대상 슬롯 존재 여부 사전 확인 | 존재하지 않는 슬롯 ID에 대한 update_component 요청 거부 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-029` | Trial 연속 수정 시 직전 receipt 무효화 | 중간 상태가 바뀐 경우 이전 receipt 재사용 차단 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |
| `MCP-030` | Trial 저장 후 즉시 유효 layout 반환 | 편집 결과를 Konva 에디터가 바로 이어서 열 수 있도록 동기화 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794 |

### ProblemAuthorSpec 기본 슬롯·한도 계약 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-031` | 캔버스 크기 한도 검증(200~2000, 기본 900×600) | 허용 범위를 벗어난 캔버스 너비·높이 컴파일 거부 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-032` | 슬롯 개수 상한 검증(200개 이하) | 과도한 슬롯 분할을 방지하기 위한 200개 상한 강제 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-033` | 슬롯 ID 전역 유일성·의미 명명 검증 | 중복 슬롯 ID 및 공백 ID 컴파일 단계 즉시 차단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-034` | prompt 단일 편집 가능 슬롯 계약 | 지문(prompt)이 편집 가능한 슬롯으로 정확히 1회만 생성 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-035` | text / text_box 슬롯 컴파일 | 단일 줄 텍스트와 자동 줄바꿈 텍스트 박스 슬롯 생성 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-036` | rect / line / circle 기본 도형 슬롯 | 좌표·크기·스타일을 가진 기본 기하 슬롯 컴파일 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-037` | polygon 3꼭짓점 이상 계약 검증 | 점 3개 미만 다각형 입력 시 컴파일 오류 반환 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-038` | choice 2보기 이상 계약 검증 | 객관식 보기가 2개 미만이면 컴파일 오류 반환 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-039` | blank 장식/입력 구분 슬롯 | decorative 플래그와 include_in_submission 역할 분리 생성 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |
| `MCP-040` | interactive_widget / solid_3d / net_2d 슬롯 | 대화형 교구와 3D 입체·2D 전개도 슬롯 선언형 컴파일 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002780 |

### ProblemAuthorSpec 프리셋 확장(기존 12종 고도화) (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-041` | fraction 프리셋 복합 슬롯 전개 | 분자·분수선·분모 슬롯 생성과 sourceSlotIds 연결 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-042` | mixed_fraction 대분수 프리셋 전개 | 자연수+분수 정렬 및 에디터 왕복 무손실 보장 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-043` | choice_card 복합 선택 카드 프리셋 | 007331 보라색 대분수 선택 카드 등 카드+수식 결합 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-044` | pattern_block 모양 조각 프리셋 | 007866 모양 조각과 목표 외곽선 좌표 정합 전개 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-045` | number_line 수직선 프리셋 | 범위·눈금·분수 라벨·빈칸 슬롯 선언형 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-046` | dimension_arc 점선 치수 호 프리셋 | 003226 현 AB 8cm 점선 곡선 치수 호 자동 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-047` | arrow 단계 화살표 프리셋 | 008631 수 모형 분할, 007974 각 겹치기 단계 화살표 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-048` | right_angle 직각 표시 프리셋 | 002777 마름모·003226 수선 OH 직각 정사각형 기호 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-049` | math_expr 수식 표현 프리셋 | 003131 근호·006619 이차함수·007075 유리식 수식 슬롯 전개 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |
| `MCP-050` | tape_diagram / math_flow / dialogue 프리셋 | 테이프 도식·연산 흐름·캐릭터 대화 프리셋 안정화 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_4_007866 |

### ProblemAuthorSpec 신규 슬롯: image·삽화 (GAP-5) (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-051` | image 슬롯 선언형 스키마 추가 | 002187 윷가락·008745 물병 삽화를 ProblemAuthorSpec에 직접 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-052` | 승인 에셋 카탈로그 ID 참조 | 임의 외부 URL 대신 저장소 내 검증된 벡터/PNG 에셋 ID 참조 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-053` | 원본 PNG 크롭 삽화 추출 참조 | 실생활 삽화 영역의 안전 크롭 참조 및 종횡비 고정 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-054` | image 슬롯 대체 텍스트(alt) 필수 계약 | 모든 삽화 슬롯에 교육적 설명 alt 텍스트 강제 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-055` | 장식 삽화 vs 풀이 필수 그림 메타 구분 | 풀이 필수 삽화(008745 수위)와 장식 삽화(002187 윷) 구분 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-056` | image 슬롯 Konva EditorShape(image) 매핑 | MCP image 슬롯을 에디터 image 도형으로 무손실 로드·편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-057` | image 슬롯 등비 크기 조절 계약 | 삽화 비율 왜곡(찌그러짐) 방지 및 크기 오버라이드 저장 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-058` | 묶음 아이콘 배열(grouped_icon_set) 프리셋 | 008728 자동차 2대씩 7묶음 중 3묶음 색칠을 선언형으로 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-059` | 비커·물병 들이 비교 삽화 프리셋 | 008745 동일 용기·수위 파라미터 기반 삽화 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |
| `MCP-060` | SVG 삽화 XSS·스크립트 정화 파이프라인 | 벡터 삽화 임베딩 시 위험 태그·외부 참조 자동 제거 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_2_002187, S3_elem_3_008745 |

### ProblemAuthorSpec 신규 슬롯: table·자료표 (GAP-5) (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-061` | table 슬롯 선언형 스키마 추가 | 007769 날짜·키 표, 002782 각기둥 표를 spec에서 직접 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-062` | 표 헤더(row/col header) 구조 정의 | 행·열 제목 셀과 데이터 셀을 구조적으로 분리 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-063` | 대각선 분할 코너 헤더 스펙 | 007711 무게/월 대각선 분할 헤더 셀 선언 지원 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-064` | 병합 셀(colspan/rowspan) 스펙 | 복합 헤더·합계 행을 위한 셀 병합 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-065` | 표 셀 내 입력 슬롯(cell blank) 바인딩 | 002782 밑면·옆면 빈 셀에 채점용 blank ID 직접 연결 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-066` | 표 셀 내 수식·분수·단위 혼합 지원 | 표 셀 안에서 분수·단위·음수 기호 자연 조판 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-067` | table 슬롯 Konva EditorShape(table) 매핑 | MCP table 슬롯을 에디터 table 객체로 무손실 왕복 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-068` | 표 제목(caption) 및 단위 메타데이터 | 표 상단 제목과 (kg), (cm) 단위를 표와 한 단위로 묶음 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-069` | 칠판 탈리 마크(tally_table) 프리셋 | 002835 학급 선거 5개 묶음 빗금 칠판 표를 데이터로 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `MCP-070` | 표 데이터-통계 그래프 단일 소스 공유 | 표와 막대/꺾은선 그래프가 같은 데이터 배열을 공유 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |

### ProblemAuthorSpec 신규 슬롯: 세로셈·path (GAP-5) (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-071` | vertical_arithmetic 세로셈 슬롯 추가 | 02135 덧셈·008540 곱셈을 기본 도형 조립 없이 선언형 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-072` | 세로셈 받아올림·받아내림 입력 슬롯 선언 | 02135 피연산자 상단 받아올림 2칸을 의미 슬롯으로 자동 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-073` | 세로셈 자리값 점선 가이드 옵션 | 008540 자리 구분 점선 안내선을 불리언 옵션으로 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-074` | 세로셈 부분곱 영역 색상 강조 옵션 | 008540 240 분홍 하이라이트 범위를 행·열 인덱스로 지정 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-075` | 세로셈 나눗셈(장제법) 선언형 스펙 | 제수·피제수·몫·중간곱·나머지 계단 구조 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-076` | 소수 세로셈 소수점 열 고정 정렬 | 소수점 위치를 기준으로 자릿수 자동 정렬 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-077` | path 슬롯 선언형 스키마 추가 | 000706 사분원 바깥 음영·곡선 경로를 SVG d 문법으로 선언 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-078` | path 슬롯 fill/stroke/pattern 스타일 지원 | 채우기 없음(fill='none') 보조선과 빗금 음영 경로 구분 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-079` | path 슬롯 Konva EditorShape(path) 왕복 | MCP path 슬롯이 에디터 path 도형으로 무손실 로드·저장 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `MCP-080` | 복합 도형 차집합 음영(shaded_region) 프리셋 | 사각형−사분원 등 넓이 음영 영역을 파라미터로 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |

### ProblemAuthorSpec 신규 프리셋: 보기·인라인·그래프 (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-081` | bogi_box (<보기>) 컨테이너 프리셋 | 006619, 006928 좌측 세로 '보기' 라벨과 ㄱ~ㅁ 2열 박스 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-082` | coord_list_box 좌표 목록 박스 프리셋 | 000175 둥근 테두리 안 2×3 좌표 목록 카드 생성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-083` | inline_choice 문장 내 괄호 선택 프리셋 | 008745, 007974, 007711 ( 가 , 나 ) 인라인 선택 슬롯 생성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-084` | stat_chart 막대·꺾은선 그래프 프리셋 | 007711, 007769 데이터 배열 기반 통계 그래프 자동 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-085` | base_ten_group 수 모형 분할 프리셋 | 008631 십모형·일모형 전체→등분 화살표 도식 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-086` | path_network 다중 간선 경로 프리셋 | 007191 입구-쉼터-약수터 다중 곡선 경로 그래프 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-087` | grid_paper 모눈종이 배경 프리셋 | 007359 삼각형·010000 전개도용 점선 격자 배경 레이어 생성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-088` | four_line_guide 4선 노트 표기 프리셋 | 009171 1 mm 단위 높이 비교용 4선 가이드 시각 선택지 생성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-089` | speech_bubble_blank 말풍선 내 빈칸 프리셋 | 002817 대화문 안에 4개 입력칸을 품은 말풍선 카드 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |
| `MCP-090` | sub_question_pair 소문항별 도형·응답 프리셋 | 000652 (1)(2) 각 소문항과 독립 도형·응답을 쌍으로 전개 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_elem_3_008745 |

### MCP 원문 충실도·수학 정확성 계약 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `MCP-091` | 의도된 오답·오독 원문 보존 계약 | 007483 민영의 '이 점 육십삼'처럼 일부러 틀린 문구를 임의 교정 금지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-092` | 원본 도형 기하 관계 충실 보존 | 거의 평행한 선을 임의로 평행 보정하지 않고 원본 좌표 관계 유지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-093` | 글자·도형·보기·정답칸 개별 슬롯 분리 | 에디터에서 요소 단위 수정이 가능하도록 단일 이미지 뭉개기 금지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-094` | 정답 answer 분리 및 test_answer 채점 검증 | 저작 시 독립 풀이로 구한 test_answer로 채점 통과 필수 확인 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-095` | 원본 PNG 정답·해설 영역 본문 격리 | 002917 하단 정답 행, 003055 방향 화살표, 007359 파란 원 본문 배제 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-096` | 폴더 분류보다 실제 PNG 문항 유형 우선 | 007769(막대 폴더 내 꺾은선), 002808(주관식 폴더 내 선택형) 정확 분류 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-097` | 분자 장식 빈칸(□) 오바인딩 방지 | 002780 분자 □를 학생 입력칸이 아닌 기호로 유지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-098` | 지문 중복 삽입 금지 자동 검증 | prompt와 별도 text_box에 동일 발문이 이중 삽입되는 오류 차단 | `ED-08` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-099` | 단위 위치 분리 계약(식과 답·괄호 %) | 00469 개, 002835 % 단위를 입력칸 외부 고정 슬롯으로 배치 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |
| `MCP-100` | 판독 불가 PNG 사유 기록 스킵(skip) | 흐림·잘림 원본은 추측 작성하지 않고 사유와 함께 skip 기록 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007483, S3_초등_6_002777 |

## 4. [API] 저장 API·충돌 방지·부분 저장 복구 (80개)

### 로컬 파일 저장 API(problems/{id}/layout-patch/) (10개 · 명세 3. API 계약 · GAP-2)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-001` | fast:true, format:false 기본 오버라이드 저장 | 지원 패치를 problem.editor_overrides.json에 빠르게 누적 저장 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469 |
| `API-002` | DSL 원본 폴백 분기 판별 | group/ungroup/points/미지원 필드 포함 시 요청 전체를 DSL 경로로 전환 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469 |
| `API-003` | 로컬 빌드(/build/) 오버라이드 합성 | DSL 컴파일 후 editor_overrides.json을 덧씌워 layout/renderer 갱신 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469 |
| `API-004` | 삭제된 빈칸 오버라이드 빌드 보존(ED-03) | 삭제한 blank 슬롯이 재빌드 후 부활하지 않도록 tombstone 유지 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469 |
| `API-005` | 신규 텍스트·정답칸 fast 오버라이드 추가(ED-04) | 새로 추가한 text/blank 슬롯이 override 기록 후 빌드에 반영 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469 |
| `API-006` | 선행 fast 오버라이드 + 후속 group DSL 병합(ED-05) | 위치 이동 오버라이드 후 group 저장·빌드 시 두 변경 모두 유지 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469 |
| `API-007` | 읽기 API 유효 layout 반환 명시(GAP-2) | DSL 원본만 읽는 도구와 화면 상태 불일치 방지를 위해 유효 layout 제공 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469 |
| `API-008` | applied 수 반환 및 요청 수 대조 | 응답의 applied 건수가 요청 patches 길이와 일치하는지 검증 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469 |
| `API-009` | 손상된 로컬 산출물 저장 전 차단(ED-09) | 무결성 가드 실패 시 기존 DSL·JSON 원본을 덮어쓰지 않고 중단 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469 |
| `API-010` | 로컬 에디터 경로 외 저장 API 혼용 차단 | 로컬 경로로 연 문항이 문제은행/Studio API로 잘못 저장되지 않도록 방지 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469 |

### 문제은행 저장 API(problem-bank/editor/{id}/) (10개 · 명세 3. API 계약 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-011` | expected_revision 낙관적 잠금 검사 | 문제은행 현재 리비전과 불일치 시 409 Conflict 반환 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-012` | expected_digest 내용 해시 일치 검사 | 동일 리비전 번호라도 산출물 다이제스트 불일치 시 충돌 차단 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-013` | 교사 쓰기 요청 403 권한 차단 | 문제은행 직접 쓰기는 관리자 전용, 교사는 403 반환 후 Studio 안내 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-014` | 교사 학생 미리보기 읽기 허용 | 쓰기는 차단하되 학생 미리보기 조회는 교사에게 정상 허용 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-015` | 문제은행 레이아웃 패치 원자적 커밋 | layout·renderer·semantic 일관성 검증 통과 시에만 리비전 반영 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-016` | 문제은행 리비전 이력 스냅샷 보존 | 편집 전 리비전을 덮어쓰지 않고 롤백 가능한 이력으로 보존 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-017` | 문제은행 충돌 응답 상세 메타데이터 | 최신 revision·digest·수정자·시각을 409 응답 본문에 포함 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-018` | 문제은행 언어별(ko/uk) 리비전 분리 | 언어별 배치 수정이 원문 언어 리비전을 오염시키지 않음 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-019` | 문제은행 원격 DB/R2 테스트 쓰기 원천 차단 | 로컬 pytest 실행 시 STORAGE_BACKEND != local이면 즉시 거부 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |
| `API-020` | 문제은행 저장 후 에디터 리비전 상태 갱신 | 저장 성공 시 클라이언트의 expected_revision·digest 자동 최신화 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777 |

### Studio 초안 저장 API(PATCH studio/problems/{id}/draft/) (10개 · 명세 3. API 계약 · GAP-1)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-021` | parent_revision + expected_version 이중 잠금 | 부모 리비전과 초안 버전이 모두 일치할 때만 PATCH 허용 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-022` | 동시 저장 경합 단일 승리 보장(ED-06) | 두 창에서 동일 expected_version으로 저장 시 하나만 200, 나머지 409 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `API-023` | 수동 편집 후 구버전 author 재작성 차단(ED-10) | 수동 PATCH 후 이전 version으로 POST author 호출 시 409 및 편집 보존 | `ED-06` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `API-024` | Studio author expected_version 필수화 정책(GAP-1) | 수동 수정 이력이 있는 초안에서 expected_version 생략 교체 차단 옵션 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-025` | Studio 패치 200개·tutor_flow 200단계 한도 | 요청 크기 및 단계 상한 초과 시 400 Bad Request 반환 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-026` | Studio 커밋 사유 1,000자 제한 검증 | 리비전 제출/커밋 사유 길이 초과 및 공백 사유 검증 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-027` | Studio 자동 저장 간격 서버 설정 준수 | 서버 제공 자동 저장 간격(기본 30초, 최소 10초) 클라이언트 적용 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-028` | Studio 초안 GET 조회 구조 일관성 | draft.version, draft.parent_revision, draft.artifacts 일관 반환 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-029` | Studio 초안 → 리비전 제출 승인 파이프라인 | 검증 통과 초안만 검토 큐 및 승인·게시 단계로 승격 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `API-030` | Studio 초안 폐기(초기화) 확인 절차 | 현재 초안을 폐기하고 parent_revision 기준으로 되돌리는 안전 API | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |

### 충돌 처리·부분 저장 복구 계약 (GAP-4) (10개 · 명세 5. 저장 계약과 불변조건 · GAP-4)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-031` | 409 Conflict 시 편집 중 문서 유지 | 충돌 응답 수신 시 사용자의 미저장 캔버스 상태를 절대 초기화하지 않음 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-032` | 충돌 해결 사용자 선택 다이얼로그 | '최신본 다시 불러오기' vs '내 변경 복사/보관' 사용자 명시 선택 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-033` | 충돌 시 자동 덮어쓰기 원천 금지 | 클라이언트 재시도 로직이 최신 버전을 몰래 가져와 덮어쓰는 행위 금지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-034` | 부분 저장 상태 분리 표시(layout/정답/튜터) | 3단계 순차 저장 중 중간 실패 시 성공 항목과 실패 항목을 명확히 구분 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-035` | 부분 저장 실패 단계만 이어서 재시도 | 이미 성공한 layout 저장을 중복 실행하지 않고 실패한 정답/튜터만 재시도 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-036` | 통합 트랜잭션 저장 API 설계(장기) | layout·정답·튜터 흐름을 단일 원자 요청으로 묶는 v2 엔드포인트 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-037` | applied < requested 불일치 사용자 알림 | 일부 패치가 적용되지 않았을 때 조용히 성공 처리하지 않고 경고 표시 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-038` | 네트워크 일시 단절 시 로컬 임시 백업 | 저장 요청 타임아웃·오프라인 시 브라우저 세션에 미저장 패치 보존 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-039` | 저장 중 중복 클릭(이중 제출) 방지 | in-flight 저장 요청 완료 전 추가 저장 호출 디바운스·잠금 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |
| `API-040` | 저장 실패 상세 오류 코드·대상 슬롯 안내 | 어느 슬롯의 어느 계약이 실패했는지 사람이 읽을 수 있는 사유 표시 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002782 |

### 패치 컴파일러 엄격도·경고 정책 (GAP-3) (10개 · 명세 5. 저장 계약과 불변조건 · GAP-3)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-041` | 없는 슬롯 update 즉시 오류 반환 | 대상 슬롯이 존재하지 않는 update 패치는 컴파일 즉시 중단 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-042` | 없는 슬롯 delete 경고(warnings) 보고(GAP-3) | 조용히 건너뛰던 미존재 delete를 warnings 배열로 호출자에게 알림 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-043` | 중복 ID add 덮어쓰기 경고/옵션 차단(GAP-3) | 기존 슬롯 ID를 덮어쓰는 add 패치에 대해 경고 또는 엄격 오류 모드 제공 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-044` | __canvas__ 대상 update 너비·높이 검증 | 캔버스 리사이즈 패치 시 200~2000 범위 및 유한 양수 검증 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-045` | 컴파일 후 renderer 자동 재생성 | 레이아웃 패치 적용 직후 renderer.json을 동일 트랜잭션에서 재컴파일 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-046` | 컴파일 후 tutor_flow 무손실 유지(ED-07) | 후속 배치·정답 저장 시 기존 튜터 흐름 단계가 소실되지 않음 | `ED-09` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_005588 |
| `API-047` | 컴파일 후 스테일 SVG 비움 처리 | 레이아웃 변경 시 구버전 SVG 캐시를 비워 시각 불일치 방지 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-048` | 보이는 슬롯 renderer 누락 시 중단(ED-09) | 렌더러 출력에서 가시 슬롯이 사라지면 데이터 손실 방지를 위해 저장 중단 | `ED-09` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_005588 |
| `API-049` | 컴파일 후 의미 계약(validate_contract_bundle) 실행 | 레이아웃-시맨틱-렌더러 교차 계약을 저장 전 최종 검증 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `API-050` | 패치별 적용 결과 상세 리포트 | 각 패치의 status(applied/skipped/error)와 사유를 구조화 반환 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 정답 검수·튜터 흐름·미리보기 API (10개 · 명세 3. API 계약 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-051` | 정답 6종 검수 저장 API | 단답·객관식·복수선택·OX·빈칸·조작형 정답 메타 저장 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-052` | 학생 미리보기 실시간 채점 API(ED-08) | 에디터 내 '앱처럼 풀어보기'에서 정답 통과·오답 거절 즉시 검증 | `ED-07` | `P1-essential` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-053` | 튜터 흐름(tutor_flow) 단계 CRUD API | 최대 200단계 힌트·단계별 풀이 흐름 저장 및 조회 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-054` | 튜터 흐름 단계 내 슬롯 강조 참조 검증 | 튜터 단계가 가리키는 슬롯 ID가 현재 layout에 실존하는지 검증 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-055` | 원본 PNG 스트리밍 조회 API | 에디터 비교 패널용 원본 이미지를 문항 ID로 안전 제공 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-056` | 학생 배포용 API 정답·해설 필드 필터링 | 학생용 응답에 answer.value, explanation, 내부 시드 미포함 강제 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-057` | 다국어(ko/uk) 오버라이드 조회·저장 API | 언어 코드별 텍스트·배치 패치 독립 저장 및 폴백 병합 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-058` | 에디터 문항 목록·검색·필터 API | 학년·단원·검수 상태·오류 여부별 빠른 문항 탐색 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-059` | 문항 복제(Clone) 새 ID 발급 API | 기존 문항 구조를 복제해 동형 문항 초안 생성 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |
| `API-060` | 리비전 간 JSON Diff 비교 API | 두 리비전의 layout·semantic·answer 변경 내역 반환 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_6_002782 |

### 인증·세션·보안·감사 API (10개 · 명세 3. API 계약 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-061` | 로컬 에디터 세션 인증 및 CSRF 보호 | 브라우저 에디터 쓰기 요청의 CSRF 토큰 및 세션 검증 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-062` | MCP Bearer 토큰 스코프 분리 | Trial 토큰과 Studio 토큰의 허용 엔드포인트·권한 분리 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-063` | 역할 기반 접근 제어(RBAC: 학생/교사/검토자/관리자) | 각 역할별 초안 작성·검토·승인·문제은행 쓰기 권한 엄격 구분 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-064` | 편집 감사 로그(누가·언제·무엇을) | 모든 layout-patch, draft PATCH, author 호출 이력 기록 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-065` | 비밀키·개인정보 응답 누출 차단 | .env 값, DB URL, 사용자 이메일 등이 API 응답에 노출되지 않음 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-066` | 요청 페이로드 크기·JSON 깊이 제한 | 비정상 대형 JSON이나 깊은 중첩으로 인한 서버 DoS 방지 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-067` | 경로 순회(Path Traversal) 차단 | editor_id나 problem_id에 `..` 포함 시 로컬 파일 접근 즉시 거부 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-068` | NaN/Infinity JSON 입력 거부 | 비표준 부동소수점 리터럴을 파싱 단계에서 즉시 차단 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-069` | API 에러 응답 표준 스키마(code/message/details) | 프론트엔드가 충돌·권한·계약 오류를 일관되게 분기 처리 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `API-070` | 헬스체크 및 API 버전 협상 헤더 | 에디터 클라이언트와 백엔드 스키마 버전 불일치 사전 감지 | `ED-06` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 성능·캐싱·동시성 API 최적화 (10개 · 명세 3. API 계약 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `API-071` | fast 저장 응답 200ms 이내 목표 | 오버라이드 누적 저장 시 전체 DSL 재포맷 생략으로 지연 최소화 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-072` | ETag / If-None-Match 기반 문항 로드 캐싱 | 변경 없는 문항 재열기 시 전송량 및 파싱 시간 단축 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-073` | 배치 검증 워커 큐 비동기 처리 | 대량 문항 재검증 시 에디터 API 응답성 저하 방지 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-074` | 원본 PNG 썸네일·적응형 해상도 제공 | 목록 화면에서는 경량 썸네일, 대조 화면에서는 원본 해상도 제공 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-075` | SQLite/Postgres Studio 스토어 트랜잭션 격리 | 동시 초안 저장 시 직렬화 격리로 레이스 컨디션 원천 차단 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-076` | 대형 문항(200슬롯) 패치 컴파일 프로파일링 | 최대 한도 문항에서도 컴파일 시간 상한 준수 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-077` | 자동 저장 요청 트로틀링 및 변경 없음 스킵 | 이전 자동 저장과 패치가 같으면 네트워크 요청 생략 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-078` | 오프라인 로컬 서버 포트 자동 탐지·재사용 | 실행 중인 로컬 오프라인 에디터 인스턴스 재사용 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-079` | 리비전 산출물 압축 저장 및 체크섬 검증 | 디스크 용량 절감과 저장 무결성 동시 확보 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `API-080` | API 지연·오류율 구조화 로깅 | 409 충돌률, 500 오류율, 평균 저장 지연 시간 관측 | `ED-04` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

## 5. [SHP] Konva EditorShape 11종 및 도형·수식 편집 (120개)

### Konva 기본 도형(rect/circle/line/connector) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-001` | rect 도형 생성·이동·크기·회전 왕복 | 사각형의 x, y, width, height, rotation, rx/ry 무손실 왕복 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-002` | circle 도형 중심·반지름·중심점 동기화 | 원 이동·크기 변경 시 중심(cx, cy), 반지름 r 및 중심점(●) 자동 동기화 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-003` | line 선분 양끝점(x1,y1,x2,y2) 직접 편집 | 선분 끝점 드래그 시 절대 좌표 갱신 및 잔존 transform 자동 제거 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-004` | connector 화살표·연결선 양끝 앵커 | 도형·블록 간 단계 화살표(→) 및 선 스타일(실선/점선) 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-005` | 삼각형(P) 및 다각형 꼭짓점 편집 | 007359, 000652 다각형 꼭짓점 드래그와 points 배열 정합 저장 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-006` | 정사각형·원 비율 고정 크기 조절 | Shift 또는 도형 계약에 따라 한 축 왜곡 없이 등비 크기 조절 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-007` | 선 스타일 프리셋(실선·은선 점선·일점쇄선) | 002917, 000727, 010000 입체 은선 점선과 접는선 스타일 지원 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-008` | 채우기·투명도·빗금(hatch) 패턴 편집 | 000706 사분원 바깥 음영·벤다이어그램용 패턴 채우기 속성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-009` | 선 끝(linecap)·꺾임(linejoin) 일관 렌더링 | Konva 캔버스와 SVG/학생 렌더러 간 모서리 표현 일치 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |
| `SHP-010` | 잠금(locked) 도형 드래그·삭제·변형 차단 | Ctrl/Cmd+L로 잠긴 도형이 선택·이동·삭제되지 않도록 보호 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002794 |

### Konva 경로·이미지·표 도형(path/image/table) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-011` | path 도형 SVG d 경로 렌더링 및 이동 | 베지어 곡선·원호·복합 음영 경로의 Konva 렌더링 및 왕복 저장 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-012` | path 도형 절대 기하 편집 시 transform 정리 | d 경로 직접 수정 시 중복 변환 행렬 제거 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-013` | image 도형 삽화 로드·비율 유지 리사이즈 | 002187 윷가락·008745 물병 이미지의 캔버스 표시·이동·등비 조절 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-014` | image 도형 크롭·대체 텍스트(alt) 속성 편집 | 인스펙터에서 이미지 alt 텍스트와 장식/필수 역할 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-015` | table 도형 행·열 그리드 Konva 렌더링 | 007769, 002782 표의 테두리·배경·셀 정렬을 에디터에 정확 표시 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-016` | table 도형 셀 텍스트·수식 인라인 편집 | 표 셀 더블클릭으로 값·단위·빈칸 슬롯 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-017` | table 도형 행/열 추가·삭제·열 너비 조절 | 표 구조 변경 시 연결된 셀 입력 슬롯 ID 무결성 유지 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-018` | table 도형 대각선 코너 헤더 렌더링 | 007711 무게/월 대각선 분할 셀 시각화 및 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-019` | table 도형 셀 병합(colspan/rowspan) 편집 | 인접 셀 병합·분할 및 테두리 정렬 유지 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |
| `SHP-020` | 외부 이미지 드래그 앤 드롭 안전 삽입 | 로컬 PNG/SVG 삽입 시 에셋 저장소 등록 및 규격 정화 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000706, S3_중등_2_002187 |

### Konva 텍스트·수식 도형(text/math) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-021` | text 도형 인라인 편집 및 기준선(anchor) 보존 | plain text 편집 시 start/middle/end anchor 드리프트 방지 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-022` | text_box 자동 줄바꿈 폭·높이 조절 | 한국어 어절 단위(keep-all) 줄바꿈과 박스 폭 조절 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-023` | 핵심 부정어 밑줄('아닌', '모두') 서식 | 000727처럼 오독 방지용 밑줄·굵게·색상 강조 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-024` | math 도형 LaTeX/수식 팝오버 편집기 | 분수·대분수·근호·지수·유리식 실시간 미리보기 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-025` | 분수·대분수 복합 슬롯 일체 이동·크기 조절 | 007331, 004536 분자·분수선·분모가 어긋나지 않게 일괄 조작 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-026` | 선분 윗줄(overline)·각도(∠)·삼각형(△) 기호 | 003226 선분 AB, 000652 84° 등 기하 기호 정확한 렌더링 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-027` | 근호 안팎 제곱(√a² vs (√a)²) 구분 조판 | 003131 근호 괄호·지수 높이 정밀 표시 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-028` | SI 단위 정체(cm, cm², kg, mm, %) 규칙 | 변수(이탤릭)와 단위(로만체) 구분 및 숫자-단위 좁은 공백 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-029` | 텍스트 빈칸(□) 장식 vs 입력 역할 전환 | 002780 분자 □는 장식, 입력 빈칸은 제출 슬롯으로 인스펙터 제어 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |
| `SHP-030` | 등호(=) 정렬 다중 행 수식 편집 | 007075 단계별 유리식 풀이 등호 수직 정렬 편집 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000727, S3_중등_3_003131 |

### 기하 주석·도형 장식 요소 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-031` | 각도 호(angle arc) 생성 및 각도 라벨 연결 | 007974, 000652 두 변 사잇각 호와 도(°) 수치 라벨 자동 부착 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-032` | 직각(90°) 기호 방향 자동 정렬 | 002777 마름모 대각선, 003226 수선 OH 교차점 직각 기호 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-033` | 점선 치수 호(dimension_arc) 곡률·라벨 편집 | 003226 현 AB 8cm 점선 곡선 치수 호의 곡률·위치 편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-034` | 직선 치수선(dimension line) 연장선·화살표 | 가로·세로·높이 치수선의 양끝 화살표와 중앙 라벨 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-035` | 등변·등각 틱 마크 및 평행 화살표 | 길이가 같은 변 1줄/2줄 표시와 평행선 화살표 기호 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-036` | 꼭짓점 라벨(A, B, C, D) 외곽 자동 오프셋 | 000652 꼭짓점 이동 시 라벨이 도형 안으로 침범하지 않게 자동 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-037` | 연장선(extension line) 및 수선의 발(H) | 000652 외각 연장선, 003226 수선 OH 보조선 작도 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-038` | 원의 중심점(●) 및 교점 마커 | 원의 중심 이동 시 `.center.dot` 자동 추적 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-039` | 회전·접기 방향 곡선 화살표 주석 | 도형 돌리기·전개도 접기 방향 표시 화살표 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `SHP-040` | 주석 요소의 부모 도형 종속 이동 | 도형 이동 시 부착된 각도 호·직각·치수선·라벨이 함께 이동 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |

### Konva 변환(Transformer) 정규화 계약 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-041` | scaleX/scaleY 즉시 폭·높이 정규화 | 트랜스포머 종료 시 scale을 1로 되돌리고 width/height에 반영 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-042` | 객체 유형별 개별 정규화 규칙 적용 | 선·원·다각형·텍스트·위젯에 단일 폭/높이 공식 강제 금지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-043` | 소수점 좌표 반올림 노이즈 억제(ED-01) | 로드 직후 반올림 차이만으로 spurious update 패치 발생 차단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-044` | 음수 크기(뒤집힘) 방지 클램핑 | 핸들을 반대편으로 과도하게 끌어도 음수 width/height 저장 차단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-045` | 최소 가시 크기(8px) 하한 보호 | 도형이나 입력칸이 0px로 소멸하는 조작 차단 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-046` | 그룹(Group) 변환 시 하위 멤버 좌표 전개 | 그룹 이동·크기 조절 결과를 각 멤버 슬롯 좌표로 정밀 반영 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-047` | 회전 각도 스냅(15°/45°/90°) 및 정규화 | 0°~360° 정규화 및 Shift 회전 스냅 지원 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-048` | 다각형 리사이즈 시 꼭짓점 points 재계산 | 다각형 크기 조절 후 scale이 아닌 실제 꼭짓점 좌표로 저장 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-049` | CSS 화면 배율(DPR/Zoom) 독립 논리 좌표 | 브라우저 줌 125%/150%에서도 논리 캔버스 좌표 오차 0 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-050` | 비등비 변형 금지 객체 핸들 제한 | 정사각형·원·interactiveWidget은 모서리 등비 핸들만 노출 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 시각 선택지·카드·말풍선 복합 도형 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-051` | choice_card 복합 선택 카드 일체 편집 | 007331 카드 테두리+배경+대분수 수식을 하나의 그룹처럼 이동·정렬 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-052` | 번호 없는 수식 박스 선택 그리드 | 008540 주황 테두리 박스 내 2×2 수식 선택지 배치 편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-053` | 4선 노트 단위 표기 시각 선택지 | 009171 4선 가이드와 '1 mm' 텍스트 높이 비율 정밀 편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-054` | 캐릭터 말풍선 + 이름표 복합 카드 | 008728, 007483 아바타·이름표·말풍선 꼬리 방향·내용 편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-055` | 말풍선 내부 인라인 빈칸 슬롯 배치 | 002817 말풍선 대화문 속 4개 입력칸의 위치·ID 연결 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-056` | 모눈종이 위 선택 가능 도형 카드 | 007359 모눈 위 삼각형 가·나, 010000 전개도 2지 선택 카드 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-057` | 입체도형 5지 복수 선택 카드 격자 | 000727 5개 입체도형과 원문자 ①~⑤ 정렬 격자 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-058` | 투영도 6개(가~바) 3×2 선택 카드 격자 | 003055 정오각기둥과 6방향 투영도 카드 균등 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-059` | 복합 선택 카드 삭제 시 부속 슬롯 일괄 정리 | 카드 삭제 시 테두리·라벨·수식 슬롯이 고아로 남지 않도록 처리 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |
| `SHP-060` | 선택지 카드 순서 교체 시 라벨(①~⑤/가~바) 자동 갱신 | 카드 위치 스왑 시 기호와 정답 ID 참조 일관 유지 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008540, S3_elem_3_008728 |

### 그래픽 스타일·색상·접근성 토큰 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-061` | DESIGN.md 시맨틱 색상 팔레트 피커 | 에디터 속성 패널에 브랜드·교육용 표준 색상 토큰 우선 제공 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-062` | 입체도형 면 색상·그라데이션 프리셋 | 002917 연두, 000727 파랑/분홍/노랑/청록/주황 입체 면 스타일 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-063` | 색각 이상 배려 패턴+색상 이중 코딩 | 그래프·음영 영역에 색상과 함께 빗금·점선 패턴 병행 옵션 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-064` | 비확대 선 두께(non-scaling-stroke) 토글 | 모바일 축소 시에도 도형 선이 가늘어져 보이지 않도록 유지 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-065` | 히트 영역(hit area) 최소 16px 확장 | 얇은 선분·점·각도 호를 마우스로 쉽게 선택하도록 투명 히트 영역 제공 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-066` | 텍스트-도형 대비(WCAG AA) 경고 | 배경색 위 텍스트 명도 대비가 부족하면 인스펙터에 경고 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-067` | 폰트 크기 하한(10px) 경고 | 라벨·지수 크기가 모바일 판독 한계 미만일 때 경고 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-068` | 스타일 복사·붙여넣기(Format Painter) | 한 도형의 선 두께·채우기·폰트 스타일을 다른 도형에 복제 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-069` | 인쇄용 흑백 미리보기 토글 | 컬러 음영이 흑백 인쇄에서도 구분되는지 에디터에서 즉시 확인 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |
| `SHP-070` | 다크·고대비 테마 미리보기 토글 | 시맨틱 토큰이 고대비 환경에서 깨지지 않는지 점검 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_중등_1_000727 |

### 도형 검색·구조화·복제·일괄 편집 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-071` | 슬롯 ID/유형별 캔버스 객체 검색 | 복잡한 100+ 슬롯 문항에서 특정 슬롯을 즉시 찾아 포커스 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-072` | 동일 유형 도형 일괄 선택 | 모든 텍스트 라벨 또는 모든 점선을 한 번에 선택해 스타일 통일 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-073` | 도형 복제(Ctrl/Cmd+D) 시 ID 충돌 방지 | 복제된 도형과 그룹 멤버에 고유 슬롯 ID 자동 부여 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-074` | 복제 시 입력칸(blank) 역할 안전 처리 | 입력칸 복제 시 장식/신규 제출 슬롯 여부를 명시적으로 구분 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-075` | 빈 영역 클릭 선택 해제 및 경계 클리핑 | 캔버스 밖으로 도형이 완전히 사라지지 않도록 경계 가드 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-076` | 다중 선택 공통 속성 인스펙터 | 여러 도형 선택 시 공통 x/y/색상/폰트 크기 일괄 편집 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-077` | 비대화형 보조선(unlisted_edges) 시각 구분 | 005588처럼 reading_order 밖의 보조선 40개를 레이어 패널에 구분 표시 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-078` | 고아 슬롯·미연결 선택지 시각 하이라이트 | 계약 위반 상태의 슬롯을 캔버스에 빨간 점선으로 즉시 강조 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-079` | 도형 바운딩 박스·좌표 툴팁 표시 | 드래그·리사이즈 중 실시간 (x, y, w, h) 수치 툴팁 표시 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `SHP-080` | 캔버스 여백 자동 맞춤(Auto-Fit) 도구 | 불필요한 하단·우측 빈 캔버스 영역을 안전 여백 기준으로 자동 정리 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 그래픽 씬 SVG 투영·내보내기 연동 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-081` | MathDocument.svg_scene() 논리 viewBox 일치 | 에디터 캔버스 크기와 SVG viewBox='0 0 W H' 완전 일치 | `ED-02` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-082` | paint_order와 SVG DOM 요소 순서 일치 | 에디터 레이어 순서가 SVG 내보내기 그리기 순서와 1:1 일치 | `ED-02` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-083` | SVG data-slot-id / data-source-ref 보존 | 내보낸 SVG에서 각 벡터 요소의 원본 슬롯 ID 역추적 가능 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-084` | SVG 인라인 ID 스코핑(그라데이션·클립) | 한 페이지 내 여러 문항 SVG의 defs ID 충돌 방지 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-085` | 단독 실행형(Standalone) SVG 다운로드 | 현재 편집 중인 그래픽을 외부 의존성 없는 SVG 파일로 저장 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-086` | Konva 캔버스 ↔ SVG 픽셀 오차 검증 | 에디터 화면과 학생 SVG 렌더러 간 위치·크기 오차 최소화 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-087` | 복합 도형 그룹의 SVG <g> 매핑 | 에디터 Group 구조를 의미 있는 SVG <g id='...'>로 출력 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-088` | 회전·대칭 도형의 SVG transform 정규화 | 부동소수점 정밀도 정리 및 표준 SVG2 transform 출력 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-089` | SVG 외부 가져오기 시 안전 프리미티브 변환 | 외부 SVG 파일을 Konva 편집 가능 도형 트리로 안전 임포트 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `SHP-090` | SVG 정적 썸네일 생성 | 검토 목록·배치 리포트용 경량 SVG 스냅샷 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |

### 다각형·원·곡선 정밀 기하 도구 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-091` | 정다각형(정삼각·정사각·정오각·정육각) 생성기 | 변 수와 반지름으로 정확한 정다각형 즉시 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-092` | 이등변·직각삼각형 치수 지정 생성 | 밑변·높이·빗변 조건을 입력해 정확한 삼각형 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-093` | 마름모·평행사변형·사다리꼴 치수 생성 | 002777 대각선 길이 기반 마름모, 밑변·윗변·높이 사다리꼴 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-094` | 원 위 현·접선·부채꼴·사분원 생성 | 003226 원 O와 현 AB, 000706 사분원 정밀 작도 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-095` | 모눈 격자 정점 스냅 다각형 작도 | 007359 모눈종이 격자 교차점에 정확히 맞물리는 삼각형 작도 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-096` | 두 선분·직선-원 교점 자동 계산 스냅 | 교차점 좌표를 해석적으로 계산해 꼭짓점/점 마커 스냅 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-097` | 수선(90°) 및 평행선 보조선 작도 도구 | 기준 선분에 수직·평행한 보조선을 원클릭 작도 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-098` | 도형 N등분(원·사각형 분할) 생성기 | 분수 색칠용 N등분 조각 다각형/부채꼴 자동 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-099` | 선대칭·점대칭 도형 복제 도구 | 대칭축/대칭 중심을 지정해 대칭 도형 즉시 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |
| `SHP-100` | 다각형 자기교차·퇴화(길이 0) 사전 경고 | 잘못된 꼭짓점 드래그로 꼬인 다각형 생성 시 경고 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_중등_1_000652 |

### 입체 겨냥도·투영도 2D 벡터 편집 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-101` | 겨냥도 실선(보이는 모서리)·점선(숨은 모서리) 토글 | 002917, 000727 입체 모서리별 가시성 점선 전환 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-102` | 정오각기둥·각뿔·원기둥·원뿔·구 겨냥도 템플릿 | 초5~중1 주요 입체도형 2D 벡터 겨냥도 빠른 삽입 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-103` | 직육면체·각기둥 전개도 모눈 편집 | 010000처럼 모눈 위 전개도 면 추가·접는선 점선·보완선 색상 지정 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-104` | 전개도 유효성(6면 겹침 없음) 사전 검사 | 010000 직육면체 전개도가 실제로 접히는지 자동 검증 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-105` | 입체도형 위·앞·옆 2D 투영도 자동 생성 | 003055 정오각기둥의 방향별 투영 사각형/오각형 카드 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-106` | 회전체(원기둥·원뿔) 타원 밑면 자동 생성 | 시점 기울기에 맞는 앞쪽 실선·뒤쪽 점선 타원 호 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-107` | 입체 치수선(가로·세로·높이) 자동 배치 | 겨냥도 모서리에 평행한 치수선과 라벨 배치 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-108` | 입체 면 강조(밑면·옆면 색상 구분) | 002782 각기둥 밑면과 옆면을 서로 다른 색상으로 강조 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-109` | 정팔면체 등 정다면체 겨냥도 지원 | 000727 ⑤번 정팔면체 등 중1 다면체 벡터 표현 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |
| `SHP-110` | 2D 겨냥도와 3D 위젯(solid_3d) 상호 전환 힌트 | 정적 겨냥도를 대화형 3D 위젯으로 승격할 수 있는 안내 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_003055 |

### 실생활 삽화·경로·벤다이어그램 편집 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `SHP-111` | 묶음 아이콘(자동차·과일·블록) 수량·색칠 편집 | 008728 묶음 수, 묶음당 개수, 색칠 묶음 수 파라미터 편집 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-112` | 물병·비커 액체 수위 파라미터 편집 | 008745 동일 비커 2개와 각 수위(%) 슬라이더 조절 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-113` | 다중 간선 경로 그래프 노드·곡선 편집 | 007191 입구-쉼터-약수터 노드 배치와 구간별 경로 수(2, 3) 설정 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-114` | 칠판·알림판 프레임 및 탈리 마크 편집 | 002835 후보 이름과 득표수 입력 시 5개 묶음 빗금 자동 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-115` | 수형도(트리 다이어그램) 가지 추가·자동 정렬 | 경우의 수·소인수분해 분기 트리 편집 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-116` | 벤다이어그램 2집합/3집합 영역 색칠 편집 | 집합 연산 영역별 빗금/색상 및 원소 텍스트 배치 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-117` | 시계(아날로그 시침·분침) 시각 파라미터 편집 | 시·분 입력으로 정확한 바늘 각도 벡터 시계 생성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-118` | 저울(양팔/전자) 기울기·눈금 파라미터 편집 | 무게 비교 문항용 저울 도식 파라미터 편집 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-119` | 달력·시간표·가격표 실생활 카드 편집 | 초등 문장제 정형 실생활 자료 카드 템플릿 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |
| `SHP-120` | 윷가락·주사위·동전·카드 확률 삽화 에셋 | 002187 윷놀이 등 확률 시행 표준 벡터 삽화 라이브러리 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008728, S3_elem_3_008745 |

## 6. [WDG] 수학 교구 위젯 및 작성 모달 (150개)

### 위젯: solid_3d (3D 입체도형) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-001` | solid_3d 위젯 Konva 캔버스 배치 및 왕복 | interactiveWidget(solid_3d) 위치·크기 편집 후 무손실 재열기 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-002` | solid_3d 등비 크기 조절 계약(EDT-001) | MathDocument.widget_patch로 비율 유지 확대/축소 및 바인딩 보존 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-003` | solid_3d 위치 이동 계약(EDT-002) | MathDocument.widget_move_patch로 좌표 이동 및 (0,0) 무변경 보장 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-004` | solid_3d 각기둥·각뿔·원기둥·원뿔·구 프리셋 | 면 수·밑면 다각형·높이 파라미터로 3D 메쉬 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-005` | solid_3d 초기 카메라 각도 및 회전 제한 설정 | 출제 의도에 맞는 초기 시점과 학생 회전 허용 여부 설정 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-006` | solid_3d 은선 점선 표시 토글 | 가려진 모서리를 점선으로 표시하는 겨냥도 모드 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-007` | solid_3d 밑면·옆면·모서리·꼭짓점 색상 강조 | 002782 밑면/옆면 구분 학습용 면별 강조 설정 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-008` | solid_3d 방향별 투영(위·앞·옆) 스냅샷 생성 | 003055 관찰 방향별 2D 투영 보기와 동기화 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-009` | solid_3d WebGL 컨텍스트 해제 및 2D SVG 폴백 | 다수 3D 위젯 전환 시 메모리 누수 방지 및 인쇄용 2D 투영 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |
| `WDG-010` | solid_3d 치수 라벨(가로·세로·높이) 3D 앵커 | 회전 시에도 치수 라벨이 해당 모서리를 추적 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_002917, S3_초등_6_002782 |

### 위젯: voxel_3d (쌓기나무) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-011` | voxel_3d 높이 행렬(Grid) 편집 모달 | 2D 격자에 층수 숫자를 입력해 3D 쌓기나무 즉시 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-012` | voxel_3d 위·앞·옆 모양 자동 계산 및 표시 | 높이 행렬에서 정면·평면·우측면 2D 투영도 자동 산출 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-013` | voxel_3d 층별(1층·2층·3층) 분해 단면도 | 각 층 배치를 별도 2D 격자로 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-014` | voxel_3d 학생 블록 쌓기/빼기 상호작용 모드 | 학생이 격자 클릭으로 블록을 쌓아 정답 모양 구성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-015` | voxel_3d 최소·최대 개수 범위 자동 검산 | 위·앞·옆 투영 조건을 만족하는 최소/최대 개수 독립 검산 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-016` | voxel_3d 숨겨진 블록 반투명 투시 토글 | 해설 모드에서 뒤쪽 가려진 블록 확인 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-017` | voxel_3d 색상별 연결 조각(소마큐브) 지정 | 조각별 색상을 지정해 결합 입체 퍼즐 구성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-018` | voxel_3d 회전 동치 채점 옵션 | 90° 회전한 동일 쌓기나무를 정답으로 인정할지 설정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-019` | voxel_3d 등비 크기·위치 편집 계약 | 배치 편집 시 높이 행렬과 정답이 불변 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |
| `WDG-020` | voxel_3d 2D 등각 SVG 정적 폴백 | 인쇄·오프라인 미리보기용 3면 음영 정육면체 SVG 출력 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_003055 |

### 위젯: graph_2d (좌표평면·함수·통계) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-021` | graph_2d 좌표축(x, y, O) 범위·눈금 편집 | 정의역·치역, 주눈금·보조눈금, 격자 표시 인스펙터 편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-022` | graph_2d 일차함수·직선 방정식 곡선 렌더링 | 017615 기울기와 점 조건 기반 직선 자동 생성 및 축 클리핑 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-023` | graph_2d 이차함수 포물선 렌더링 | 006619 y=ax²+bx+c 포물선과 x절편(-1, 3)·꼭짓점 자동 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-024` | graph_2d 유리·무리함수 점근선·시작점 렌더링 | 007186 무리함수 곡선과 직선 교점(해설 전용 분리) 렌더링 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-025` | graph_2d 원의 방정식·도형 이동 시각화 | 006843 중심(-1,2)·반지름 3 원과 평행/대칭이동 도형 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-026` | graph_2d 점 찍기·직선 작도 학생 상호작용 | 학생이 격자 교차점을 클릭해 좌표·함수를 직접 작도 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-027` | graph_2d 부등식 영역 음영(실선/점선 경계) | 경계 포함 여부에 따른 선 스타일과 반평면/포물선 음영 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-028` | graph_2d 통계 막대·꺾은선 그래프 모드 | 007711, 007769 자료 표 기반 막대·꺾은선·물결선 그래프 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-029` | graph_2d 특수점(절편·교점) 라벨 겹침 회피 | 축·곡선과 겹치지 않는 빈 사분면에 좌표 라벨 자동 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |
| `WDG-030` | graph_2d 등비 크기·위치 편집 및 SVG 출력 | 배치 편집 시 함수식·데이터·정답 불변 및 선명한 SVG 출력 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_017615 |

### 위젯: geometry_2d (평면도형·작도·전개도) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-031` | geometry_2d 다각형·원·현·수선 선언형 편집 | 000652 외각 연장선, 003226 원·현·수선·직각·치수호 통합 구성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-032` | geometry_2d 모양 조각(pattern_block) 조작 모드 | 007866 조각 드래그·회전·뒤집기 및 목표 외곽선 정합 채점 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-033` | geometry_2d 모눈종이(지오보드) 도형 작도 모드 | 007359 격자 점 연결로 삼각형·사각형 작도 및 성질 채점 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-034` | geometry_2d 전개도(SolidNetView) 2D↔3D 접기 | 010000 직육면체 전개도 접기 미리보기 및 유효성 검증 | `ED-02` | `P1-essential` | `partial` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-035` | geometry_2d 도형 N등분 클릭 색칠 모드 | 원·직사각형 분할 조각을 클릭해 분수 크기 색칠 채점 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-036` | geometry_2d 선대칭·점대칭 작도 모드 | 대칭축/대칭 중심 기준 나머지 반쪽 도형 작도 및 채점 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-037` | geometry_2d 도형 밀기·뒤집기·돌리기 애니메이션 | 변환 결과를 단계적으로 확인하는 학습·해설 모드 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-038` | geometry_2d 각도·길이 라벨 자동 충돌 회피 | 도형 꼭짓점 이동 시 치수·각도 라벨 자동 재배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-039` | geometry_2d 자·컴퍼스 작도 제약 모드 | 눈금 없는 자와 컴퍼스로 수직이등분선·각의 이등분선 작도 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |
| `WDG-040` | geometry_2d 등비 크기·위치 편집 및 바인딩 보존 | 위젯 이동·크기 변경 시 내부 기하 조건·정답 불변 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_4_007359 |

### 위젯: protractor_2d (각도기·자 측정) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-041` | protractor_2d 투명 각도기 드래그·회전 조작 | 학생이 각도기 중심을 꼭짓점에 맞추고 밑금을 변에 정렬 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-042` | protractor_2d 안쪽/바깥쪽 0°~180° 눈금 표시 | 좌/우 어느 방향 각도도 읽을 수 있는 이중 눈금 렌더링 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-043` | protractor_2d 꼭짓점·변 스냅 보조 옵션 | 모바일 터치 오차를 줄이는 선택적 중심·밑금 자석 스냅 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-044` | protractor_2d 각도 그리기(작도) 상호작용 | 주어진 각도(예: 65°)만큼 반직선을 회전해 작도 및 ±ε 채점 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-045` | protractor_2d 두 각 겹쳐 비교 도식 | 007974 막대 각 가·나를 겹쳐 크기 비교하는 2단계 도식 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-046` | ruler_2d 투명 눈금자(cm/mm) 측정 위젯 | 드래그·회전 가능한 자로 선분·물체 길이 측정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-047` | ruler_2d 비영점(예: 2cm 시작) 측정 출제 옵션 | 끝 눈금에서 시작 눈금을 빼는 길이 측정 문항 지원 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-048` | set_square_2d 삼각자 평행선·수선 작도 위젯 | 30-60-90 / 45-45-90 삼각자 이동·회전 작도 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-049` | protractor_2d 키보드 미세 회전(1°/5°) | 접근성 및 정밀 측정을 위한 키보드 각도 조작 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |
| `WDG-050` | protractor_2d 초기화(Reset) 및 정적 SVG 폴백 | 초기 위치 복원 및 인쇄 시 각도기 눈금 벡터 출력 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007974, S3_중등_1_000652 |

### 작성 모달: 세로셈(덧셈·뺄셈·곱셈·나눗셈) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-051` | 세로셈 덧셈·뺄셈 작성 모달 | 02135 664+257처럼 피연산자 입력 시 자리값 정렬·가로선 자동 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-052` | 세로셈 받아올림/받아내림 빈칸 토글 | 02135 상단 받아올림 2칸을 제출 슬롯으로 자동 생성·정답 계산 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-053` | 세로셈 결과 자리별 개별 입력칸 생성 | 일·십·백 자리 결과 빈칸을 우→좌 Tab 순서로 자동 바인딩 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-054` | 세로셈 곱셈 부분곱 작성 모달 | 008540 869×4의 각 자리 부분곱(36, 240, 3200)과 최종 합 자동 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-055` | 세로셈 자리값 점선 안내선 토글 | 008540 자리 구분 세로 점선을 체크박스로 켜고 끄기 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-056` | 세로셈 특정 부분곱·셀 색상 강조 설정 | 008540 240 영역을 분홍 박스로 지정해 의미 질문과 연결 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-057` | 세로셈 나눗셈(장제법) 작성 모달 | 피제수·제수 입력 시 몫·중간곱·나머지 계단과 빈칸 자동 생성 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-058` | 소수 세로셈 소수점 정렬 모달 옵션 | 소수 덧셈·뺄셈·곱셈의 소수점 열 자동 정렬 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-059` | 세로셈 복면산(임의 자리 빈칸) 편집 | 피연산자 중간 자리를 클릭해 빈칸/정답 슬롯으로 전환 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |
| `WDG-060` | 세로셈 모달 재열기(재편집) 지원 | 생성된 세로셈을 더블클릭해 파라미터 모달로 다시 수정 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_elem_3_008540 |

### 작성 모달: 수 모형(baseTenBlock) & 숫자 카드 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-061` | baseTenBlock 수 모형 작성 모달 | 정수 값 입력으로 천·백·십·일 3D 등각 모형 자동 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-062` | baseTenBlock 나눗셈 등분 그룹 도식 | 008631 69 → 화살표 → 3개 상자(23씩) 분할 도식 원클릭 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-063` | baseTenBlock 덧셈·뺄셈 묶음·지우기 표시 | 받아올림 10개 묶음 테두리와 뺄셈 X표/취소선 옵션 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-064` | 숫자 카드(Number Card) 작성 모달 | 007483 중앙 카드 2.63, 숫자 타일 조합 문항용 카드 일괄 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-065` | 숫자 카드 색상·테두리·그림자 프리셋 | 주황·보라·파랑 등 단원별 강조 카드 스타일 프리셋 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-066` | 숫자 카드 드래그 배치 응답 연결 | 학생이 숫자 카드를 빈칸에 끌어 놓아 수를 만드는 상호작용 연결 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-067` | 분수·대분수 카드 작성 모달 | 007331 대분수 덧셈식 카드를 오차 없이 생성·편집 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-068` | 부등호 비교(○) 카드 세트 생성 | 두 수/식 카드 사이에 >, =, < 선택 원형 슬롯 자동 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-069` | 수 배열표(100판/규칙표) 작성 모달 | 행·열 수와 시작값·규칙으로 수 배열표 및 빈칸 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |
| `WDG-070` | 수 모형·숫자 카드 모달 재열기 편집 | 생성 후 속성 수정 시 기존 배치와 정답 바인딩 유지 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_초등_4_007483 |

### 작성 모달: 시각 자료(통계·분수·실생활) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-071` | 막대·꺾은선 그래프 작성 모달 | 007711, 007769 제목·단위·데이터 표 입력으로 그래프 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-072` | 막대+꺾은선 병렬 비교 생성 옵션 | 007711 동일 데이터로 두 그래프를 나란히 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-073` | 띠그래프·원그래프 백분율 작성 모달 | 항목별 값 입력 시 합계 100% 검증 및 부채꼴/누적 막대 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-074` | 그림그래프 아이콘 크기 단위 모달 | 큰/중간/작은 아이콘 단위와 항목별 수량 입력으로 자동 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-075` | 칠판 탈리 마크(선거·조사) 작성 모달 | 002835 후보명·득표수 입력 시 5개 묶음 빗금 칠판 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-076` | 원형·막대 분수 등분 색칠 모달 | 분모(등분 수)·분자(색칠 수) 입력으로 분수 도형 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-077` | 묶음 아이콘(자동차·구슬) 분수/곱셈 모달 | 008728 묶음 수·묶음당 개수·색칠 묶음 수로 묶음 그림 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-078` | 비커·물병 들이 비교 작성 모달 | 008745 용기 라벨(㉮, ㉯)과 수위 입력으로 비교 그림 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-079` | 다중 간선 경로 그래프 작성 모달 | 007191 노드 이름과 구간별 경로 개수(2, 3) 입력으로 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |
| `WDG-080` | 4선 노트 단위 표기 작성 모달 | 009171 올바른/틀린 1 mm 표기 비교 시각 선택지 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007711, S3_초등_4_007769 |

### 위젯·모달 공통 계약 및 학생 조작 연계 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-081` | 위젯 스펙 JSON 단일 원본(Single Source) | 에디터와 학생 렌더러가 동일한 widget JSON 계약을 소비 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-082` | 위젯 내부 슬롯 고유 네임스페이스 | 교구ID.슬롯명 규칙으로 전역 슬롯 ID 충돌 원천 방지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-083` | 위젯 편집 시 내부 정답·슬롯 바인딩 불변 | 위젯 크기·위치 변경 후 describe() 및 채점 결과 완전 일치 | `ED-08` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-084` | 위젯 터치 최소 44×44px 타깃 보장 | 태블릿·모바일 학생 앱에서 오터치 방지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-085` | 위젯 키보드 탐색 및 ARIA 라벨 | 스크린리더·키보드 전용 학습자를 위한 교구 접근성 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-086` | 위젯 상태 초기화(Reset) 및 제출 직렬화 | 학생 조작 결과를 JSON으로 저장·복원·채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-087` | 위젯 오류 경계(Error Boundary) 격리 | 단일 위젯 렌더 오류가 전체 에디터 캔버스를 멈추지 않음 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-088` | 위젯 미리보기 정적 썸네일 생성 | 에디터 캔버스 성능을 위한 경량 정적 캐시 및 선택 시 활성 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-089` | 위젯 버전 마이그레이션 하위 호환 | 신규 위젯 속성 추가 시 기존 저장 문항 무오류 로드 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `WDG-090` | 위젯별 ED-02 왕복·ED-08 채점 회귀 테스트 | 모든 위젯 추가 시 왕복·채점 자동 테스트 필수 등록 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |

### 수직선·좌표·부등식 전용 위젯 확장 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-091` | 수직선 범위·등분 눈금·화살표 편집 | 정수·분수·소수 등분 눈금과 점프 화살표 선언형 구성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-092` | 수직선 위 빈칸 입력 슬롯 고정 배치 | 특정 눈금 값에 대응하는 단답 입력칸 자동 정렬 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-093` | 일차부등식 해범위 수직선 작도 위젯 | 001540 부등식 해를 열린(○)/닫힌(●) 끝점과 방향 막대로 작도 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-094` | 연립부등식 공통 범위 빗금 음영 위젯 | 두 부등식 해범위 교집합 자동 계산 및 빗금 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-095` | 이중 수직선(비와 비율·속력) 위젯 | 002817 비와 비율 대응 관계를 두 수직선으로 시각화 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-096` | 어림하기 범위(이상·이하·초과·미만) 수직선 | 002808 어림 결과 범위를 끝점 기호로 정확 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-097` | 수직선 드래그 점 스냅 및 채점 | 학생이 점을 끌어 지정 눈금에 놓으면 수치 동치 채점 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-098` | 수직선 생략 물결표(단축 구간) 지원 | 큰 수 범위에서 0과 시작 눈금 사이 단축 기호 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-099` | 수직선 밀집 분수 라벨 상하 교차 배치 | 인접 분수 라벨 겹침 자동 회피 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |
| `WDG-100` | 수직선 등비 스케일 및 SVG 선명 출력 | 뷰포트 축소 시에도 눈금선과 끝점 기호 선명 유지 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002808, S3_중등_2_001540 |

### 중·고등 대수·확률·집합 전용 위젯 확장 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-101` | 벤다이어그램(2원·3원) 대화형 영역 색칠 위젯 | 006928 집합 연산 결과 영역을 학생이 클릭해 채점 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-102` | 함수 대응 화살표 다이어그램 위젯 | 정의역 X → 공역 Y 화살표 연결로 함수/일대일대응 판별 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-103` | 조립제법·다항식 나눗셈 계산 틀 위젯 | 고1 다항식 조립제법 계수·나머지 빈칸 정렬 위젯 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-104` | 대수 타일(x², x, 1) 인수분해 조작 위젯 | 타일 조합으로 직사각형 넓이 = 인수분해 식 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-105` | 이차함수-판별식 연동 그래프 위젯 | 006619 계수 a, b, c 부호 변화에 따른 포물선 시뮬레이션 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-106` | 원-직선 위치관계 거리 d vs r 위젯 | 006843 원의 중심과 직선 사이 거리·교점 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-107` | 격자 최단 경로(도로망) 경우의 수 위젯 | 장애물·필수 경유점 격자 도로망 경로 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-108` | 수형도·표본공간 확률 트리 위젯 | 002187 윷놀이 4개 던지기 (앞/뒤) 표본공간 16가지 트리 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-109` | 줄기와 잎 그림·도수분포표·히스토그램 위젯 | 중1 통계 단원 단일 데이터 기반 복합 통계 위젯 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |
| `WDG-110` | 산점도·상관관계 그래프 위젯 | 중3 산점도 점 분포와 기준선 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006928, S3_고등_1_006843 |

### 실생활 측정·시간·화폐 교구 위젯 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-111` | 아날로그 시계 바늘 드래그 조작 위젯 | 시침·분침 연동 드래그로 시각 맞추기 및 경과 시간 채점 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-112` | 디지털-아날로그 시계 변환 위젯 | 오전/오후 12시간제·24시간제 상호 변환 학습 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-113` | 양팔저울 추 올리기·등식 성질 위젯 | 좌우 무게 균형 시뮬레이션 및 방정식 등식 성질 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-114` | 전자저울·용수철저울 눈금 읽기 위젯 | g/kg 단위 눈금 바늘 확대 읽기 위젯 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-115` | 메스실린더·비커 L/mL 눈금 읽기 위젯 | 008745 들이 측정 눈금선과 메니스커스 수위 읽기 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-116` | 온도계(섭씨 영상/영하) 읽기 위젯 | 0°C 기준 양수/음수 온도 눈금 시각화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-117` | 화폐(동전·지폐) 조합 계산 위젯 | 동전·지폐를 끌어다 놓아 목표 금액 만들기 채점 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-118` | 달력 날짜·요일 규칙 탐색 위젯 | 월간 달력에서 특정 패턴 칸 선택 및 날짜 계산 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-119` | 소금물 농도·레시피 비율 비커 위젯 | 물·소금 양과 농도(%) 변화를 비커 도식으로 연동 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |
| `WDG-120` | 거리·속력·시간 이동 다이어그램 위젯 | 출발점·도착점·만나는 지점 화살표 도식 생성 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_3_009171 |

### 3D·전개도·절단면 심화 위젯 기능 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-121` | 전개도 임의 면 클릭 3D 접기 시뮬레이터 | 010000 전개도의 각 면을 0°~90° 부드럽게 접어 겹침 확인 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-122` | 입체도형 평면 절단면(단면) 인터랙티브 슬라이서 | 절단 평면 각도를 조절해 삼각형·사각형·원 단면 관찰 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-123` | 회전체 2D 평면도형 360° 회전 생성기 | 직사각형·직각삼각형·반원을 회전축 중심으로 돌려 회전체 생성 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-124` | 다면체 오일러 공식(V−E+F=2) 면/모서리 카운터 | 000727 다면체 꼭짓점·모서리·면 클릭 카운팅 상호작용 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-125` | 정육면체 전개도 마주보는 면 쌍 강조 | 전개도에서 평행한 면·만나는 꼭짓점을 색상으로 연결 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-126` | 입체도형 최단 거리(전개도 위 직선) 시각화 | 겉면을 따라가는 최단 경로를 3D와 전개도에서 동시 표시 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-127` | 3D 좌표공간(x, y, z) 점·벡터 뷰어 | 고등 기하 공간좌표·정사영 시각화 위젯 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-128` | AR/터치 제스처 핀치 줌·두 손가락 회전 | 태블릿 학생 앱에서의 자연스러운 3D 입체 조작 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-129` | 3D 위젯 저전력/감속(reduced-motion) 모드 | 애니메이션 감속 설정 및 저사양 기기 자동 품질 조정 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |
| `WDG-130` | 3D 위젯 카메라 북마크(교사 설명 시점 저장) | 튜터 흐름 단계별 최적 3D 카메라 각도 자동 전환 | `ED-02` | `P3-longterm` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_010000, S3_초등_6_003055 |

### 위젯 저작 검증·자동 검산 연계 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-131` | 세로셈 입력-정답 자동 독립 검산 | 02135 664+257의 받아올림(1, 1)과 결과(9, 2, 1) 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-132` | 통계 그래프 데이터-눈금 간격 일치 검산 | 007711 큰 눈금 5kg / 5칸 = 1칸 1kg 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-133` | 탈리 마크 득표수-백분율 독립 검산 | 002835 12/(7+12+5)×100 = 50% 독립 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-134` | 도형 치수-넓이·둘레 공식 독립 검산 | 002777 마름모 대각선 넓이, 002794 둘레→한 변 독립 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-135` | 원·현·수선 피타고라스 거리 독립 검산 | 003226 r=6, AB=8 → OH=√(6²−4²)=2√5 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-136` | 이차함수 그래프 절편-계수 부호 독립 검산 | 006619 x절편 -1, 3 및 위로 볼록 → ㄱ, ㄷ 참 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-137` | 다중 간선 경로 곱의 법칙 독립 검산 | 007191 2×3=6 경로 수 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-138` | 분수 색칠 비율-정답 분수 동치 검산 | 008728 3/7 색칠 비율 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-139` | 전개도 면 수·대칭성·접힘 가능성 검산 | 010000 직육면체 6면 전개도 유효성 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |
| `WDG-140` | 쌓기나무 높이 행렬-투영도 일치 검산 | 위·앞·옆 투영도와 3D 블록 배치 모순 여부 자동 검산 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_4_007711 |

### 위젯 카탈로그·확장 플러그인 아키텍처 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `WDG-141` | 위젯 레지스트리 단일 매니페스트 | 에디터·학생 렌더러·MCP가 공유하는 위젯 목록 및 스키마 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-142` | 위젯별 속성 인스펙터 자동 폼 생성 | JSON Schema 기반으로 위젯 편집 UI를 일관되게 렌더링 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-143` | 위젯 카테고리·학년·단원 검색 팔레트 | 저작자가 단원에 맞는 교구를 빠르게 찾는 검색 모달 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-144` | 위젯 골든 예제(Golden Fixture) 카탈로그 | 각 위젯의 표준 출제 예시를 원클릭으로 캔버스에 삽입 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-145` | Component First 위반 감지 및 위젯 승격 제안 | 독립 선 4개 조합 감지 시 사각형/교구 전환 안내 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-146` | 위젯 번들 지연 로딩(Code Splitting) | Three.js 등 무거운 3D 위젯을 필요 시에만 로드해 초기 속도 확보 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-147` | 위젯 단위 스냅샷·회귀 테스트 하네스 | 위젯 업데이트 시 기존 모든 문항 번들 회귀 자동 실행 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-148` | 위젯 다국어 라벨(축 제목·단위) 바인딩 | 위젯 내부 텍스트를 언어별 오버라이드로 안전 번역 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-149` | 위젯 인쇄·PDF 정적 변환 어댑터 | 모든 대화형 위젯의 300dpi 벡터 출력 인터페이스 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `WDG-150` | 미지원 위젯 구버전 안전 폴백 카드 | 신규 위젯을 구버전 앱이 열 때 깨지지 않고 업그레이드 안내 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

## 7. [DOC] 문서 흐름·<보기>·소문항·표·말풍선 블록 (100개)

### 문서 흐름(vertical) vs 캔버스(absolute) 분리 (10개 · 명세 2. 구성과 데이터 흐름 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-001` | 순수 문서 흐름 문항 캔버스 0px 원칙 | 000175, 001540, 006843, 006928 등 그래픽 없는 30.8% 문항 순수 흐름 처리 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-002` | MathDocument 논리 블록 투영(paragraph/graphic) | Layout v1 regions를 문서 블록과 그래픽 씬으로 무손실 투영 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-003` | 문서 블록 교차 배치(지문→도형→추가 지문→응답) | 고정 좌표 없이 블록 순서만으로 복합 지문 구조 표현 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-004` | 지문-우측 도형 2단 페어 블록 | 003226, 006619, 007191, 002187 데스크톱 2단 → 모바일 1단 자동 전환 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-005` | 병렬 2열 도형 비교 블록 | 007711 막대·꺾은선 그래프 2열 배치 및 모바일 수직 전환 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-006` | 식과 답 2줄 응답 블록 | 00469 '식:'과 '답:(   )개' 정형 문서 응답 블록 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-007` | 블록 소유권 단일화 및 빈 블록 거부 | 모든 슬롯이 정확히 1개 블록에 소속되며 빈 블록 차단 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-008` | 문서 블록 순서 변경 시 참조 무결성 | 블록 위아래 이동 시 semantic_ref·choice_refs·blank_refs 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-009` | 문서 모델 비영속 원칙(Layout v1 단일 원본) | MathDocument는 투영 어댑터이며 별도 저작 파일을 복제하지 않음 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_중등_2_001540 |
| `DOC-010` | 모바일(360px)·데스크톱(1200px) flow 투영(LAY-001) | viewport_width 기반 비율 유지 축소 및 확대 왜곡 방지 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_중등_1_000175, S3_중등_2_001540 |

### <보기> 및 조건 박스 문서 블록 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-011` | <보기> 좌측 세로 라벨 + 둥근 테두리 블록 | 006619, 006928 한국 수학 시험 표준 <보기> 컨테이너 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-012` | <보기> ㄱ·ㄴ·ㄷ·ㄹ·ㅁ 자동 번호 목록 | 항목 추가·삭제 시 자음 기호 자동 정렬 및 내어쓰기 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-013` | <보기> 2열 → 1열 반응형 자동 전환 | 006619 ㄱ~ㅁ 2열 수식 명제를 좁은 화면에서 1열로 재배치 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-014` | 좌표·수 목록 2×3 둥근 카드 박스 | 000175 A(-1,-5)~F(0,3) 좌표 목록을 캔버스 없이 문서 그리드로 배치 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-015` | 조건 박스(가·나·다) 단계 조건 컨테이너 | 복수 조건 문항의 가/나/다 블록 정형 스타일 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-016` | 보기 항목 ID ↔ 객관식 조합 선지 역참조 | 선지 '① ㄱ, ㄴ'이 보기 항목 ID를 의미적으로 참조 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-017` | 보기 박스 내 인라인 수식·분수·부등식 혼용 | 텍스트와 수식이 섞여도 줄간격·정렬이 균일하게 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-018` | 강조 테두리 색 변형(기본·주황·파랑) | 008540 주황 박스 등 문맥별 테두리 색상 토큰 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-019` | 보기 박스 여백·패딩 DESIGN.md 준수 | 일관된 카드 반경·테두리 두께·내부 패딩 적용 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |
| `DOC-020` | 보기 박스 중첩 깊이 제한(최대 2단계) | 모바일 가독성 저하 방지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_중등_1_000175, S3_고등_1_006619 |

### 소문항 (1)(2)(3) 계층 문서 구조 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-021` | 공통 지문 + 소문항 (1)(2) 목록 블록 | 008745, 007711, 000652, 002187 공통 발문 아래 소문항 계층화 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-022` | 소문항별 독립 그래픽 블록 귀속 | 000652 (1) 삼각형과 (2) 사각형을 각 소문항 블록에 바인딩 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-023` | 소문항별 독립 응답·채점 슬롯 매핑 | 각 소문항이 개별 정답·단위·부분 점수 슬롯 보유 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-024` | 소문항별 독립 풀이·해설 대응 | 해설 영역에서 (1), (2) 풀이를 해당 소문항 ID와 정확 매핑 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-025` | 소문항 2열(데스크톱) → 1열(모바일) 전환 | 000652 좌우 배치 소문항 도형을 모바일에서 세로 배치 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-026` | 소문항 번호 스타일((1)(2) / ①② / 가·나) | 문항 유형에 맞는 소문항 번호 자동 생성 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-027` | 공통 지문 단위·조건 하위 상속 | 상위 발문의 단위(cm, °)와 전제 조건을 하위 소문항에 공유 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-028` | 소문항 순서 재정렬 시 참조 보존 | 소문항 순서 변경 시 연결된 도형·정답·해설 ID 유지 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-029` | 연계형 소문항(앞 결과 활용) 메타 표기 | 소문항 간 의존 관계를 튜터 흐름과 연계 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |
| `DOC-030` | 소문항 부분 정오표 및 단계 피드백 | 제출 후 (1) 맞음 / (2) 틀림 개별 피드백 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007711 |

### 자료 표·대화 말풍선·실생활 카드 블록 (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-5)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-031` | HTML 의미론적 자료 표 블록 | 007769, 002782 고정 사각형 대신 접근 가능한 th/td 표 블록 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-032` | 표 셀 내 단답 입력칸 바인딩 | 002782 밑면·옆면 표 빈 셀에 학생 입력 슬롯 직접 연결 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-033` | 좁은 화면 표 가로 스크롤 안전 래퍼 | 모바일에서 열이 많은 표가 화면을 깨지 않도록 안전 래핑 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-034` | 캐릭터 말풍선 카드 블록 | 008728, 007483 인물 아바타·이름표·말풍선을 단일 블록으로 구성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-035` | 말풍선 내 세로 분수·인라인 빈칸 지원 | 008728 3/7 분수, 002817 4개 빈칸이 말풍선 안에서 자연스럽게 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-036` | 말풍선 카드 ↔ 선택지 직접 바인딩 | 진경/현진, 민영/두준 말풍선 카드 클릭으로 정답 선택 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-037` | 말풍선 2열 → 1열 반응형 전환 | 모바일에서 두 캐릭터 카드를 위아래로 깔끔하게 배치 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-038` | 칠판·알림판·가격표 프레임 블록 | 002835 학급 선거 칠판 등 실생활 배경 프레임 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-039` | 단계 화살표 도식 컨테이너(전 → 후) | 008631, 007974 변화 전/후 그림과 중앙 화살표 정렬 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |
| `DOC-040` | 삽화 대체 텍스트(alt) 및 캡션 결합 | 그림과 설명 캡션이 화면 전환 시 분리되지 않도록 결합 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002782 |

### 해설·정답·힌트·튜터 흐름 분리 블록 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-041` | 학생 배포 본문에서 해설·정답 완전 격리 | 정답값·풀이·해설 그림이 학생용 JSON에 0바이트 포함 | `ED-07` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-042` | 해설 전용 도형·그래프 격리 블록 | 007866 완성 예시, 003055 방향 화살표, 007186 교점 그래프 격리 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-043` | 정답 표시 그림(원본 하단) 자동 배제 | 002917 하단 정답 행, 007359 파란 원, 010000 정답 전개도 배제 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-044` | 단계별 풀이(Step-by-Step) 블록 | 004536 통분 단계, 007075 유리식 전개, 006843 완전제곱식 단계 분리 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-045` | 대입 검산 목록 해설 블록 | 001540 x=-2..2 대입 참/거짓 검증 목록 정렬 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-046` | 등호(=) 정렬 다중 행 풀이 컨테이너 | 007075 여러 줄 식의 등호 수직 정렬 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-047` | 튜터 흐름(tutor_flow) 200단계 연동 블록 | 각 튜터 단계가 본문 특정 슬롯을 강조하며 힌트 제공 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-048` | 오답 분석·오개념 주의 콜아웃 블록 | 007483 '소수점 아래는 숫자만 차례로 읽음' 등 오개념 교정 해설 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-049` | 해설 내 본문 보기·도형 역참조 링크 | 해설 'ㄱ. 그래프의 축이...'가 본문 보기 ㄱ 항목과 연결 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |
| `DOC-050` | 정답 요약 배지(검토/해설 모드 전용) | 최종 정답과 단위를 검토 화면 상·하단에 명확히 표기 | `ED-07` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866, S3_초등_5_002917 |

### 수식·텍스트 조판 규칙(한국어+수학) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-051` | 사칙연산 기호(+, −, ×, ÷) 표준화 | 하이픈·알파벳 x 대신 수학 연산자 기호와 좌우 간격 통일 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-052` | 세로 분수·대분수 인라인 줄높이 자동 보정 | 한글 지문 속 분수가 위아래 줄과 겹치지 않게 행간 확장 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-053` | 위첨자(x²)·아래첨자(a₁)·근호(√) 조판 | 003131, 003226, 006619 지수·근호 높이와 괄호 자동 확장 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-054` | 선분 윗줄·직선·호·각도·삼각형 기호 | 003226 선분 AB, ∠ABC, △ABC, ∥, ⊥, ≡, ∽ 표준 조판 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-055` | 집합·명제·순열·조합 기호 | 006928 ∈, ⊂, ∪, ∩, ∅, ₙPᵣ, ₙCᵣ 표준 조판 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-056` | 원문자(①~⑤)·한글 기호(ㄱ~ㅁ, ㉮~㉰) 통일 | OS/폰트별 크기 편차를 없애는 일관된 기호 렌더링 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-057` | SI 단위 정체(cm, m, kg, mm, cm²) 강제 | 변수(이탤릭)와 단위(로만체) 엄격 구분 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-058` | 한글 어절 줄바꿈(keep-all) 및 수식 보호 | 한글 단어·짧은 수식이 줄 끝에서 쪼개지지 않도록 보호 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-059` | 문항 번호(34., 118, 01) 학생 발문 자동 정리 | 원본 문제집 일련번호가 학생 화면에 남지 않도록 정제 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |
| `DOC-060` | 부정어 밑줄('아닌', '옳지 않은') 스타일 | 000727 핵심 부정어 강조 밑줄(underline-offset 적용) | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_5_004536 |

### 인라인 빈칸·괄호 선택·단위 구문 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-061` | 장식 빈칸(□)과 입력 빈칸 엄격 분리 | 008631 69÷3=□, 002780 분자 □는 장식, 입력칸은 제출 슬롯 | `ED-08` | `P0-core` | `implemented` | `PASS` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-062` | 인라인 괄호 선택 `( 가 , 나 )` 원자 래핑 | 008745, 007974, 007711 선택 구문이 두 줄로 찢어지지 않게 보호 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-063` | 괄호 단답 `(      )%` 단위 밀착 구문 | 002835 입력칸과 `%` 단위가 다른 줄로 분리되지 않도록 결합 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-064` | 기호 채우기(○표, △표) 지시문·응답 구문 | 002917 직육면체 모두 찾아 ○표 하기 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-065` | 부등호 빈칸 `○` 비교 구문 | 두 식 사이 >, =, < 선택 원형 슬롯 구문 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-066` | 빈칸 번호 라벨(㉠, ㉡ / (가), (나)) | 다중 빈칸 문항의 각 빈칸 고유 식별 라벨 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-067` | 복합 정답(중심 좌표 + 반지름) 라벨 구문 | 006843 '원의 중심: (  ,  ), 반지름의 길이: [  ]' 구조화 입력 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-068` | 집합/나열형 복수 단답 안내 구문 | 001540 '-2, -1, 0'처럼 쉼표/다중 칩 입력 안내 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-069` | 조사 자동 호응(은/는, 이/가, 을/를) | 007711 '( 월 , 무게 )을/를' 같은 문장 조사 처리 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |
| `DOC-070` | 숫자 고정폭(tabular-nums) 정렬 | 세로셈·표·좌표 목록 숫자 열 수직 정렬 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008631, S3_elem_3_008745 |

### 문서 읽기 순서(reading_order) & 접근성 (GAP-7) (10개 · 명세 8. 빈틈과 결정 필요 사항 · GAP-7)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-071` | reading_order와 paint_order 독립 보존 | 레이어(앞뒤) 변경이 읽기 순서를 망가뜨리지 않음 | `ED-01` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-072` | reading_order 편집 패널 UI(GAP-7) | editor_next에서 블록·슬롯 읽기 순서를 드래그로 지정하는 패널 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-073` | 비대화형 보조선(unlisted_edges) 예외 규칙 | 005588 보조선 40개만 예외 보존하고 누락 입력칸은 실패 처리 | `ED-01` | `P1-essential` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-074` | 키보드 Tab 포커스 이동 순서 검증 | 발문 → 교구 입력칸(우→좌/행→열) → 선택지 → 제출 순 이동 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-075` | 스크린리더 수식 음성 읽기(MathSpeak) 훅 | 수식 AST에서 한국어 음성 대체 텍스트 생성 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-076` | 문항 랜드마크(발문·자료·응답·해설) ARIA | 보조기기 영역 점프 지원 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-077` | 텍스트 200% 확대 시 겹침 0건 | 저시력 확대 환경에서 문서 블록 자동 재배치 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-078` | 색상 단독 정보 전달 금지 검사 | 색칠·강조에 텍스트/패턴 보조 단서 동반 확인 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-079` | 읽기 순서 번호 오버레이 검토 모드 | 에디터에서 1→2→3 읽기 순서를 시각적으로 점검 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |
| `DOC-080` | 접근성 감사 체크리스트 자동 리포트 | alt 누락·읽기 순서 이상·대비 부족 자동 집계 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002782 |

### 문서 템플릿·다국어·인쇄 조판 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-081` | 대표 유형별 문서 템플릿(10종) | 사칙연산·세로셈·보기형·도형2단·통계비교·말풍선 템플릿 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-082` | 다국어(ko/uk/en) 길이 200% 확장 내성 | 우크라이나어 번역 시 겹침 없이 문서 흐름 자동 확장 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-083` | 다국어 선지 열 수 자동 재계산 | 번역 선지가 길어지면 5열→2열→1열 자동 전환 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-084` | 다국어 로캘 소수점(3.14 vs 3,14)·단위 매핑 | 언어별 소수점·단위·선지 기호(① vs A)) 규칙 분리 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-085` | 언어별 배치 오버라이드 폴백 체인 | 언어 전용 패치 → 기본 패치 → 자동 레이아웃 순 적용 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-086` | A4/B4 시험지 1단·2단 인쇄 조판 | 문항 단위 페이지 분할 방지(break-inside: avoid) | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-087` | 학생 시험지 vs 교사 해설지 분리 출력 | 동일 문항 묶음에서 시험지·정답지 각각 자동 생성 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-088` | 인쇄용 흑백·고대비 팔레트 자동 변환 | 컬러 음영을 인쇄 가능한 빗금·회색조로 변환 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-089` | 서술·주관식 풀이 필기 여백 옵션 | 인쇄 시 문항 아래 필기 공간 높이 지정 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `DOC-090` | 세트형(공통 지문 공유) 다문항 컨테이너 | 하나의 자료 표/그래프를 여러 문항이 공유하는 구조 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |

### 문서 구조 품질·메타데이터 관리 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `DOC-091` | 문항 출처·학년·단원 메타데이터 연결 | SQLite 인덱스 정보와 경로 보완 여부(classification_origin) 구분 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-092` | 원본 PNG 관찰 기록 비침습 링크 | 문항별 원본 PNG 경로와 시각 관찰 메모 연결 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-093` | 문서 전용 vs 그래픽 혼합 비율 자동 집계 | 전수 감사에서 30.8% vs 69.2% 분포 추적 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-094` | 문항 복잡도 지표(블록 수·슬롯 수·수식 밀도) | 편집 난이도와 렌더링 부하 사전 추정 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-095` | 문서 직렬화 결정론(키 순서·포맷 고정) | 동일 입력에서 항상 동일한 JSON diff 보장 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-096` | 미지원 블록 안전 폴백 표시 | 신규 블록 유형을 구버전 렌더러가 만나면 안전 안내 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-097` | 지문-응답 단위 불일치 정적 검사 | 지문 '몇 cm²인가'와 응답 단위 메타 불일치 경고 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-098` | 괄호·따옴표 짝 맞춤 및 공백 정규화 | 오타 및 불필요한 연속 공백 저장 전 정제 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-099` | OCR 오인식 혼동 문자(l/1, O/0) 경고 | 원본 판독 시 자주 발생하는 기호 혼동 경고 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `DOC-100` | 문서 아웃라인 트리 사이드바 동기화 | 긴 소문항·보기 문항의 블록 탐색 트리 제공 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |

## 8. [PCH] 패치·오버라이드·경계 계약 (100개)

### Zero-Diff 왕복 및 경계 계약 (ED-01) (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-001` | 무변경 로드→저장 패치 0건 보장(ZERO_DIFF_ROUND_TRIP) | 편집 없이 열었다 저장할 때 spurious update/delete 패치 0건 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-002` | 좌표 반올림 드리프트 억제 | 부동소수점 반올림만으로 불필요한 x/y 패치가 생기지 않도록 정규화 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-003` | 복합 도형 sourceSlotIds 필수 선언(COMPOSITE_SOURCE_SLOT_IDS) | 분수·대분수·선택 카드 등 합성 가상 객체의 원본 슬롯 ID 배열 필수 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-004` | sourceSlotIds 대상 실존 검사(COMPOSITE_SOURCE_SLOT_EXISTS) | 가상 객체가 가리키는 모든 sourceSlotIds가 layout.slots에 실존 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-005` | 패치 대상 유효성 사전 검사(PATCH_TARGET_EXISTS) | update/delete 대상이 __canvas__, 실존 슬롯, 또는 유효 합성 객체인지 확인 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-006` | 삭제 후 잔존·고아 슬롯 차단(NO_ORPHAN_DELETE) | 합성 도형 삭제 시 모든 하위 sourceSlotIds가 누락 없이 제거 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-007` | 프론트-백엔드 교차 경계 계약 일치 | editorBoundaryContracts.ts와 test_editor_boundary_contracts.py 규칙 동기화 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-008` | 복합 분수 패치 저장 무손실(d0278b82 회귀) | 007331 대분수 카드 이동·크기 변경 시 분자·분모·선 패치 손실 0건 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-009` | 계약 위반 시 EditorContractError 상세 보고 | phase(requires/ensures/invariants)·rule·target·message 구조화 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `PCH-010` | MathDocument.to_layout() 120벌 전수 왕복 일치 | 실제 문항 120벌에서 왕복 후 Layout·Renderer 완전 일치 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_6_005588 |

### 로컬 오버라이드 엔진(editor_overrides.json) (10개 · 명세 5. 저장 계약과 불변조건 · GAP-2)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-011` | 오버라이드 버전(version=1) 스키마 검증 | 미지원 오버라이드 버전·알 수 없는 최상위 키 즉시 거부 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-012` | 일반 텍스트 슬롯 anchor 보정(_normalize_text_slot_override) | plain text에 레거시 width/height 패치가 와도 기준선(start/middle/end) 보존 | `ED-03` | `P0-core` | `partial` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-013` | 텍스트 빈칸(□) 사각형 패치 보정 | □ 이동 시 font_size 비례 사각형 치수 안전 보정 | `ED-03` | `P0-core` | `partial` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-014` | 정답 입력칸 상호작용 메타 정화(sanitize_answer_input_content) | 크기 조절 시 digit/segment 입력 의미와 include_in_submission 보존 | `ED-03` | `P0-core` | `partial` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-015` | 절대 기하 패치 시 구 transform 제거 | line(x1,y1,x2,y2) 및 path(d) 직접 패치 시 잔존 transform 삭제 | `ED-03` | `P0-core` | `partial` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-016` | 원 중심점(`.center.dot`) 자동 동기화 | 원(circle) 이동 시 중심점(●) 텍스트 슬롯 위치 자동 추적 | `ED-03` | `P0-core` | `partial` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-017` | 삭제 tombstone 보존 및 재빌드 방어(ED-03) | 삭제된 blank·text 슬롯이 /build/ 재실행 후 부활하지 않음 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-018` | 신규 슬롯 fast 오버라이드 추가(ED-04) | fast:true로 추가한 텍스트·정답칸을 override에 기록하고 빌드에 반영 | `ED-03` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-019` | 무관 슬롯 1바이트 비변이 검증 | 패치 대상 외 다른 슬롯이 단 하나라도 변경되면 오류 반환 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |
| `PCH-020` | 오버라이드 초기화(DSL 기본 배치 복원) | 수동 오버라이드 파일 제거 후 DSL 기본 배치로 안전 복귀 | `ED-03` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_6_005588 |

### DSL 폴백 및 혼합 패치 병합 (ED-05) (10개 · 명세 5. 저장 계약과 불변조건 · GAP-2)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-021` | group/ungroup 포함 요청 DSL 경로 자동 전환 | 묶기·해제 패치가 하나라도 있으면 요청 전체를 DSL 수정으로 처리 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `PCH-022` | points 포함 다각형 패치 DSL 경로 전환 | 꼭짓점 배열(points) 변경을 DSL 원본에 안전 기록 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `PCH-023` | 선행 fast 오버라이드 + 후속 group 병합(ED-05) | 기존 위치 이동 오버라이드가 group DSL 저장 후에도 되돌려지지 않음 | `ED-05` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588 |
| `PCH-024` | DSL group 추가 시 기존 멤버 슬롯 보존 | Group(id=..., member_ids=...) 삽입 시 멤버 슬롯 속성 불변 | `ED-05` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588 |
| `PCH-025` | DSL ungroup 시 멤버 슬롯 독립 유지 | 그룹만 제거하고 소속 슬롯들은 그대로 유지 | `ED-05` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588 |
| `PCH-026` | export된 build_problem_template() 내 그룹 복제 지원 | 함수형 템플릿에서도 group 복사·편집이 구문 오류 없이 반영 | `ED-05` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588 |
| `PCH-027` | DSL AST 수정 후 구문 유효성(compile) 사전 검사 | 잘못된 Python 코드가 problem.dsl.py에 쓰이기 전 차단 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `PCH-028` | DSL 재컴파일 시 유효 오버라이드만 선별 재적용 | DSL 구조 변경으로 사라진 슬롯을 가리키는 구 오버라이드 정리 안내 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `PCH-029` | DSL 수정 전 원본 백업(원자적 교체) | 쓰기 도중 실패 시 기존 problem.dsl.py 손상 방지 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `PCH-030` | DSL vs 유효 layout 차이 진단 도구 | 오버라이드로 인해 DSL과 화면이 다른 슬롯 목록을 명시적 보고 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### Studio 패치 컴파일러(compile_layout_patches) (10개 · 명세 5. 저장 계약과 불변조건 · GAP-3)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-031` | add 패치 신규 슬롯 및 리전 소유권 등록 | 추가된 슬롯이 유효 region과 reading_order에 일관 등록 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-032` | update 패치 대상 슬롯 속성 부분 병합 | 지정된 필드만 갱신하고 미지정 의미·상호작용 속성 보존 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-033` | delete 패치 슬롯·리전·읽기순서·그룹 연쇄 정리 | 삭제된 슬롯 ID가 regions/reading_order/groups에 잔존하지 않음 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-034` | layer 패치(front/forward/back/backward) paint_order 반영 | 슬롯 배열 순서만 변경하고 reading_order는 독립 유지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-035` | __canvas__ update 패치 캔버스 크기 갱신 | width/height 변경 및 유효 범위(200~2000) 검증 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-036` | 없는 슬롯 update 즉시 실패 계약 | 존재하지 않는 target에 대한 update 거부 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-037` | 없는 슬롯 delete 경고 보고 및 applied 대조(GAP-3) | 건너뛴 delete를 warnings로 보고해 잘못된 MCP 패치 조기 발견 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-038` | 기존 ID add 덮어쓰기 경고/차단 옵션(GAP-3) | 의도치 않은 슬롯 덮어쓰기 방지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-039` | 컴파일 직후 renderer 재생성 및 누락 가드(ED-09) | 가시 슬롯이 renderer에서 누락되면 즉시 실패하고 기존본 유지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-040` | 컴파일 직후 tutor_flow 보존(ED-07) | 후속 배치/정답 패치 후에도 튜터 흐름 200단계 무손실 유지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |

### 위젯·교구 패치 불변계약(EDT-001/EDT-002) (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-041` | interactive_widget 등비 크기 패치(widget_patch) | 양수 scale로 width/height 비율 1e-12 이내 일치 검증 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-042` | interactive_widget 비등비 확대 차단 | width만 변경하거나 가로·세로 배율이 다른 패치 거부 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-043` | interactive_widget 위치 이동 패치(widget_move_patch) | 유한 dx, dy 이동 및 (0, 0) 시 빈 패치 {} 반환 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-044` | interactive_widget 단일 축(x만) 이동 패치 차단 | x와 y가 쌍으로 오지 않은 불완전 위치 패치 거부 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-045` | interactive_widget 내부 widget payload 변조 차단 | 배치 패치로 widget 내부 수학 파라미터 수정 시도 거부 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-046` | 위젯 패치 후 describe() 응답 바인딩 불변 | 편집 전후 choice_refs, blank_refs, input_slots 완전 일치 | `ED-02` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-047` | 위젯 패치 후 validate_contract_bundle 통과 | 편집된 layout으로 재컴파일한 renderer가 모든 교차 계약 통과 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-048` | NaN/Inf/bool 패치 수치 원천 차단 | Python bool(True/False)이나 비유한 실수 패치 거부 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-049` | 위젯 10종 실데이터 등비·이동 전수 회귀 | 실제 번들의 모든 interactive_widget 10개 자동 편집 검증 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_5_002917 |
| `PCH-050` | 교구 크기 변경과 수학적 실제 치수 분리 | 화면 픽셀 확대가 정사각형 변 길이(cm)와 정답(cm²)을 변경하지 않음 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_5_002917 |

### 정답·의미 보호 패치 불변계약 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-051` | 배치 패치로 정답 입력칸 삭제 경고·보호 | semantic.answer.blanks에 연결된 입력칸 삭제 시 명시적 확인/차단 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-052` | 배치 패치로 semantic.answer 변조 금지 | layout-patch API가 정답값·단위·해설을 임의 변경하지 않음 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-053` | 선택지 슬롯 삭제 시 choice_refs 정합성 검사 | 선택지가 참조하는 슬롯 삭제 시 깨진 참조 즉시 차단 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-054` | 장식 빈칸(□)의 제출 슬롯 오전환 방지 | 002780 분자 □에 include_in_submission이 잘못 켜지지 않도록 검증 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-055` | Semantic-Solvable 정답·해설 일치 검증 | 002777, 002778 해설 불일치 같은 계약 위반을 저장·감사에서 검출 | `ED-08` | `P0-core` | `implemented` | `PASS` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-056` | 배치 수정 후 학생 미리보기 6종 채점 불변(ED-08) | 도형·빈칸 이동 후에도 기존 정답 통과·오답 거절 유지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-057` | 원본 PNG와 오프라인 초안 input.png 바이트 일치 | 초안 이미지 변조·불일치 시 PASS 대신 NOT_CHECKED 격리 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-058` | 학생 배포용 layout/renderer 비밀 필드 미노출 | 패치 적용 후에도 정답값이나 내부 해설 키가 슬롯에 유출되지 않음 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-059` | 다국어 텍스트 패치 시 수식·슬롯 참조 보존 | 번역 텍스트 저장 시 내부 빈칸 ID나 단위 바인딩 손실 0건 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `PCH-060` | 문항 ID(problem_id) 패치 변경 원천 금지 | 어떤 패치로도 문항 고유 ID를 바꿀 수 없도록 불변 강제 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |

### 패치 Diff·정규화·충돌 병합 유틸 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-061` | EditorDocument → ProblemJson 최소 Diff 계산 | 실제 값이 바뀐 필드만 추려 최소 크기 LayoutPatch 배열 생성 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-062` | 동일 대상 연속 패치 압축(Coalesce) | 같은 슬롯의 연속 x/y 업데이트를 최종 1개 패치로 병합 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-063` | add 직후 delete 상쇄 제거 | 한 세션에서 추가했다 바로 삭제한 슬롯의 불필요 패치 제거 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-064` | add 직후 update 병합 | 신규 슬롯 추가와 후속 속성 변경을 단일 add 패치로 정리 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-065` | 패치 배열 결정론적 정렬 | 동일 편집 결과에서 항상 같은 순서의 패치 배열 생성 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-066` | 저장 전 패치 Diff 사람이 읽는 요약 뷰 | 변경된 슬롯 수, 이동/크기/삭제/그룹 내역을 저장 전 미리보기 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-067` | 역패치(Inverse Patch) 생성 지원 | 특정 패치 묶음을 정확히 되돌리는 역연산 계산 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-068` | 3-Way 패치 충돌 탐지(서로 다른 슬롯 병합) | 두 사용자가 서로 다른 슬롯을 고친 경우 충돌 범위 정확 식별 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-069` | 패치 크기·200개 상한 자동 분할 안내 | 대량 편집 시 Studio 200개 한도 초과 사전 경고 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-070` | 실패 패치 최소 반례 JSON 원클릭 추출 | 패치 오류 발생 시 재현 가능한 최소 fixture 자동 생성 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 오프라인·Studio 재작성 보호 패치 정책 (ED-10) (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-1)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-071` | Studio 수동 편집 후 구버전 author 409 차단(ED-10) | 수동 PATCH 후 구 version으로 재작성 시도 시 409 및 편집 보존 | `ED-10` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `PCH-072` | Studio author expected_version 누락 정책 점검(GAP-1) | 수동 편집 이력이 있는 초안에 version 없이 덮어쓰기 방지 정책 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-073` | 오프라인 재작성 시 기존 editor_overrides.json 감지 | 수동 수정 파일 존재 시 알림 없이 덮어쓰지 않고 경고 반환 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-074` | 오프라인 재작성 후 잔존 오버라이드 호환성 검사 | 남아있는 override 대상 슬롯이 새 DSL에 존재하는지 자동 검증 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-075` | 오프라인 재작성 시 비호환 오버라이드 격리 백업 | 새 배치와 맞지 않는 구 오버라이드를 삭제 전 백업/보고 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-076` | Studio author-revision 승인/게시 문항 차단 유지 | 승인·게시된 문항은 직접 리비전 덮어쓰기 불가 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-077` | 재작성 전후 슬롯 ID 매핑 리포트 | MCP 재작성 시 유지/추가/삭제된 슬롯 ID 목록 요약 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-078` | 재작성 시 기존 튜터 흐름·정답 검수 보존 옵션 | 배치만 재생성할 때 기존 검증된 튜터 단계 유지 여부 선택 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-079` | 재작성 이력 감사 태그(actor=mcp vs human) | 사람의 수동 수정과 MCP 자동 생성을 이력에서 명확히 구분 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `PCH-080` | 재작성 실패 시 기존 유효 초안 무손상 롤백 | 컴파일·계약 실패 시 이전 초안 100% 보존 | `ED-10` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |

### 다국어·로캘 오버라이드 패치 계층 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-081` | 언어별(ko/uk/en) 오버라이드 독립 저장 | 번역문 줄바꿈·폭 조정이 한국어 원본 오버라이드를 오염시키지 않음 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-082` | 언어별 텍스트 패치와 공통 기하 패치 분리 | 도형 좌표 수정은 공통 레이어, 번역문은 언어 레이어에 저장 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-083` | 다국어 오버라이드 빌드 합성 검증 | 로캘별 빌드 시 공통+언어 오버라이드가 올바른 우선순위로 병합 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-084` | 원본 슬롯 삭제 시 다국어 고아 오버라이드 정리 | 한국어 원본에서 슬롯 제거 시 타 언어 잔존 패치 자동 정리/경고 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-085` | 다국어 수식·단위 토큰 보존 검사 | 번역 패치에서 수식 구문이나 빈칸 참조가 깨지지 않았는지 검증 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-086` | 다국어 텍스트 박스 오버플로 자동 감지 | 우크라이나어 번역문 적용 후 텍스트 잘림 슬롯 자동 검출 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-087` | 다국어 패치 왕복 Zero-Diff 검증 | 번역 문항 로드 후 미편집 저장 시 패치 0건 보장 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-088` | 미번역 잔존 문자열 패치 리포트 | 타깃 로캘에서 원문 언어가 남아있는 텍스트 슬롯 목록화 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-089` | 로캘별 선지 기호·소수점 치환 비파괴 | 표시용 치환이 원본 semantic 정답값을 변형하지 않음 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-090` | 로캘 오버라이드 수리 도구(repair_localized) 연동 | 손상된 다국어 아티팩트 일괄 복구 스크립트와 계약 일치 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

### 패치 무결성·보안·장애 복구 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `PCH-091` | 손상 산출물 Fail-Fast 무결성 가드(ED-09) | 잘못된 JSON/누락 필드 감지 시 쓰기 즉시 중단 및 기존본 보존 | `ED-09` | `P0-core` | `implemented` | `PASS` | — |
| `PCH-092` | 원자적 파일 쓰기(임시 파일 → rename) | 로컬 파일 저장 중 프로세스 중단 시 반쪽 파일 생성 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-093` | 패치 페이로드 스키마·타입 엄격 검증 | 허용되지 않은 타입·음수 크기·비유한 숫자 입력 단계 차단 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-094` | 패치 적용 전후 체크섬(digest) 갱신 | 저장 성공 시 새 내용 해시를 산출해 다음 낙관적 잠금에 사용 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-095` | 연속 패치 시 메모리·스냅샷 누수 방지 | 장시간 편집 세션에서도 패치 버퍼 크기 상한 유지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-096` | 패치 직렬화 UTF-8(BOM 안전 읽기, 무BOM 쓰기) | Windows/Linux 간 파일 인코딩 차이로 인한 파싱 오류 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-097` | 패치 적용 타임아웃·무한 루프 가드 | 순환 그룹 참조 등 비정상 패치 그래프 감지 시 즉시 중단 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-098` | 패치 테스트 픽스처 자동 익명화 | 오류 보고용 패치 스냅샷에서 인증 토큰·개인 경로 제거 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-099` | 패치 회귀 테스트 CI 필수 게이트 | 패치 엔진 수정 시 ED-01~ED-10 전수 통과 없이는 병합 불가 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `PCH-100` | 패치 계약 변경 버전 기록(Changelog) | 패치 규격 변경 시 호환 범위와 마이그레이션 절차 명시 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

## 9. [EDT] 편집기 조작·단축키·레이어·읽기순서·Undo (90개)

### 도구 단축키 및 키보드 컨텍스트 제어 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-10)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-001` | 10종 도구 단축키(V/H/L/A/R/O/P/T/M/Esc) | 선택·팬·선·화살표·사각형·원·삼각형·텍스트·수식·Esc 즉시 전환 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-002` | 맨 앞·맨 뒤 단축키 US 자판 수정(GAP-10) | Ctrl/Cmd+Shift+]·[에서 event.code(BracketRight/Left) 및 }/{ 모두 인식 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-003` | 앞·뒤 한 칸 단축키(Ctrl/Cmd+]·[) | 선택 도형의 z-order를 한 단계씩 이동 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-004` | 선택·전체선택·복사·붙여넣기·복제·잠금·삭제 | Ctrl/Cmd+A/C/V/D/L, Delete/Backspace 표준 편집 단축키 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-005` | 그룹 묶기·해제 단축키(Ctrl/Cmd+G / +Shift) | 다중 선택 도형 즉시 묶기 및 해제 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-006` | 방향키 1px / Shift+방향키 10px 미세 이동 | 잠긴 도형(locked) 제외 선택 객체 픽셀 단위 정밀 이동 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-007` | 입력란 포커스 시 단축키 자동 비활성화 | 텍스트/수식/인스펙터 input 포커스 중 캔버스 단축키 간섭 차단 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-008` | 학생 미리보기·갤러리·플레이그라운드 단축키 격리 | 편집 모드가 아닌 뷰에서 캔버스 단축키 동작 차단 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-009` | macOS Cmd / Windows Ctrl 크로스 플랫폼 바인딩 | event.metaKey || event.ctrlKey 일관 처리 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-010` | 단축키 치트시트 모달(? 키) | 에디터 내 모든 단축키 목록을 즉시 확인하는 도움말 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

### 선택·다중 선택·그룹 내부 편집 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-011` | 단일 클릭 선택 및 Shift+클릭 다중 토글 | 복수 도형을 직관적으로 추가/제외 선택 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-012` | 드래그 선택 상자(Marquee Selection) | 빈 영역 드래그로 영역 내 미잠금 도형 일괄 선택 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-013` | 잠긴 도형(locked) 선택·이동·삭제 제외 | Ctrl/Cmd+A 전체 선택 및 드래그 이동에서 잠긴 도형 보호 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-014` | 그룹 더블클릭 내부 진입 편집 | 그룹을 해제하지 않고 내부 라벨·분수·도형만 선택 수정 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-015` | Esc 키 단계별 선택 해제 | 내부 편집 → 그룹 선택 → 선택 해제 → 선택 도구(V) 순 복귀 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-016` | 겹친 도형 순환 선택(Alt+클릭) | 선·라벨·면이 겹쳐 있을 때 아래 레이어 도형 정밀 선택 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-017` | 합성 도형(sourceSlotIds) 일체 선택 표시 | 분수·선택 카드 선택 시 소속 슬롯 전체를 하나의 경계로 표시 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-018` | 레이어 패널 ↔ 캔버스 양방향 선택 동기화 | 사이드바 클릭 시 캔버스 포커스, 캔버스 클릭 시 사이드바 하이라이트 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-019` | 선택 도형 수 및 바운딩 치수 상태바 표시 | 현재 선택 개수와 통합 x, y, w, h 즉시 확인 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |
| `EDT-020` | 선택 상태 비영속화 | 편집기 선택/호버 상태가 저장 JSON에 절대 섞이지 않음 | `ED-05` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007331, S3_초등_6_005588 |

### 스냅·정렬·균등 분배·정밀 배치 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-021` | 스마트 스냅 안내선(좌·중·우 / 상·중·하) | 드래그 중 인접 도형·캔버스 중앙에 맞춰 정렬 가이드선 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-022` | 격자(Grid) 스냅 및 간격 설정 | 모눈종이·좌표 도형 배치용 5px/10px/20px 격자 스냅 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-023` | Alt 키 드래그 중 임시 스냅 해제 | 미세 조정이 필요할 때 일시적으로 자유 이동 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-024` | 다중 객체 6방향 정렬(좌/가로중앙/우/상/세로중앙/하) | 선택지 카드·도형 행/열 정렬 1클릭 처리 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-025` | 다중 객체 가로·세로 균등 분배 | 000727 5개 입체도형, 003055 6개 투영도 간격 균등 배분 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-026` | 회전 각도 스냅(15°/30°/45°/90°) | 각도·삼각형·화살표 회전 시 정확한 각도 스냅 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-027` | 꼭짓점·중점·중심점 기하 스냅 | 선분 끝점과 다각형 꼭짓점이 틈 없이 맞물리도록 스냅 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-028` | 인스펙터 수치 직접 입력(x, y, w, h, 회전) | 소수점 정밀 좌표 직접 입력 및 Enter 적용 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-029` | 캔버스 눈금자(Ruler) 및 가이드라인 | 상단·좌측 픽셀 눈금자에서 드래그로 보조 가이드선 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |
| `EDT-030` | 충돌·겹침 실시간 경고 하이라이트 | 입력칸이나 선택지가 서로 겹칠 때 편집 중 즉시 경고 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007359, S3_초등_6_003055 |

### 레이어(paint_order) 및 읽기 순서(reading_order) 관리 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-7)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-031` | 레이어 순서 4종(맨앞/앞/뒤/맨뒤) 조작 | paint_order를 변경하고 Studio/로컬 패치로 정확 저장 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-032` | 레이어 패널 드래그 앤 드롭 순서 변경 | 시각적 계층 목록에서 도형 z-order 직관 조정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-033` | 레이어 눈(가시성)·자물쇠(잠금) 원클릭 토글 | 복잡한 도형 편집 시 배경 임시 숨김·잠금 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-034` | 그룹 트리 접기/펼치기 계층 표시 | 그룹과 소속 멤버 슬롯을 트리 구조로 시각화 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-035` | 읽기 순서(reading_order) 전용 탭/패널(GAP-7) | paint_order와 분리된 접근성·낭독 순서 편집 UI | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-036` | 읽기 순서 자동 추천(좌→우, 상→하) | 현재 배치 기준으로 합리적인 읽기 순서 초안 자동 생성 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-037` | 읽기 순서 번호 배지 캔버스 오버레이 | 1, 2, 3… 순서 배지로 읽기 흐름을 한눈에 검수 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-038` | 비대화형 보조선(unlisted_edges) 자동 분류 표시 | 005588 보조선처럼 읽기 순서 제외 대상 시각 구분 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-039` | 입력칸·선택지 읽기 순서 누락 실시간 차단 | 제출 대상 슬롯이 읽기 순서에서 빠지지 않도록 보호 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-040` | 레이어 변경 시 reading_order 불변 검증 | 앞뒤 순서 변경이 읽기 순서를 덮어쓰지 않음 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 되돌리기(Undo)·다시 실행(Redo)·히스토리 (GAP-8) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · GAP-8)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-041` | 문서 스냅샷 기반 Undo(Ctrl/Cmd+Z) | 최대 50개 스냅샷 스택으로 안전한 이전 상태 복원 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-042` | Redo(Ctrl/Cmd+Y 및 Ctrl/Cmd+Shift+Z) | 되돌린 작업을 Windows/macOS 표준 단축키로 다시 실행 | `ED-02` | `P0-core` | `partial` | `NOT_CHECKED` | — |
| `EDT-043` | 문항 로드 시 Undo 스택 초기화 | 이전 문항의 히스토리가 새 문항에 섞이지 않도록 정리 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-044` | 스택 비어 있을 때 저장 리비전 복원 확인 | 더 이상 되돌릴 스냅샷이 없을 때 사용자 확인 후 저장 리비전 로드 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-045` | 드래그 연속 이동 단일 스냅샷 병합 | 마우스 드래그 종료 시점 1회만 스냅샷 기록 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-046` | 타이핑 연속 입력 디바운스 병합 | 텍스트 편집 시 글자마다 스택 50개가 소진되지 않도록 병합 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-047` | Undo/Redo 후 Dirty 상태 정확 계산 | 초기 스냅샷으로 완전히 되돌리면 미저장 표시 해제 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-048` | 스냅샷 메모리 상한 모니터링(GAP-8) | 대형 200슬롯 문항에서 메모리 사용량 실측 후 필요 시 명령 스택 전환 검토 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-049` | 자동 저장과 Undo 스택 독립 유지 | 자동 저장이 실행되어도 사용자의 Undo/Redo 히스토리를 지우지 않음 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-050` | 히스토리 되돌리기 후 선택 상태 안전 정리 | Undo로 사라진 슬롯 ID가 선택 목록에 남지 않도록 정리 | `ED-02` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

### 줌·팬·뷰포트·캔버스 탐색 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-051` | 화면 이동 도구(H) 및 Space+드래그 팬 | 확대된 캔버스에서 부드럽게 시야 이동 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-052` | Ctrl+휠 줌(25%~400%) 및 포인터 중심 확대 | 세밀한 각도 호·분수 라벨 편집 시 정밀 확대 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-053` | 화면 맞춤(Fit to Screen) 및 100% 실제 크기 | 단축키·툴바로 캔버스 전체 보기 즉시 복귀 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-054` | 반응형 뷰포트 탭(모바일 360px / 태블릿 / 데스크톱) | PreviewViewportTabs로 화면 폭별 흐름·축소 즉시 확인 | `ED-02` | `P1-essential` | `partial` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-055` | 캔버스 크기(__canvas__) 인스펙터 편집 | 200~2000 범위 내 캔버스 너비·높이 직접 조정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-056` | 캔버스 확대/팬 상태와 문항 좌표 완전 분리 | 에디터 뷰포트 변환이 저장 JSON에 영향 0 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-057` | 미니맵/네비게이터(대형 캔버스용) | 고배율 확대 시 전체 문항 내 현재 위치 확인 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-058` | 고해상도(2x/3x DPR) 선명 렌더링 | 레티나·고DPI 모니터에서 Konva 텍스트·선 흐림 제거 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-059` | 리사이즈 시 캔버스 컨테이너 자동 재측정 | 사이드바 토글·창 크기 변경 시 부드러운 재계산 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `EDT-060` | 터치패드 핀치 줌·두 손가락 팬 지원 | 노트북 트랙패드에서의 자연스러운 탐색 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |

### 속성 인스펙터·컨텍스트 메뉴·툴바 UX (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-061` | 선택 객체 유형별 맞춤 속성 인스펙터 | 도형·텍스트·수식·표·위젯마다 유효한 속성만 깔끔하게 노출 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-062` | 읽기 전용 의미 속성 잠금 배지 | DSL 원본에서만 변경해야 하는 수학 조건·정답 필드 구분 안내 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-063` | 우클릭 컨텍스트 메뉴(복사/복제/잠금/묶기/레이어/삭제) | 자주 쓰는 편집 동작에 마우스 즉시 접근 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-064` | 상단 툴바 저장 상태 인디케이터 | 저장됨 / 미저장 변경 있음 / 자동 저장 중 / 충돌 발생 명확 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-065` | 저장 경로 배지(로컬 파일 / 문제은행 / Studio 초안) | 현재 문항이 어느 API 계열로 저장되는지 상시 표시 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-066` | 권한별 UI 제어(교사 문제은행 읽기 전용 배지) | 교사가 문제은행 문항 열람 시 쓰기 비활성화 및 Studio 전환 안내 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-067` | 빠른 삽입 팔레트(기본 도형·프리셋·교구·모달) | 자주 쓰는 수학 요소 1클릭 삽입 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-068` | 오류·경고 토스트 및 슬롯 점프 링크 | 계약 위반 알림 클릭 시 해당 슬롯 선택 및 중앙 포커스 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-069` | 창 닫기 전 미저장 변경 이탈 경고(beforeunload) | 저장하지 않은 편집 손실 방지 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-070` | 패널 레이아웃 크기 조절 및 접기 | 작은 노트북 화면에서도 넓은 캔버스 작업 공간 확보 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 자동 저장·로컬 복구·동시 편집 UX (10개 · 명세 3. API 계약 · GAP-4)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-071` | Studio 자동 저장 타이머(서버 설정, 기본 30초/최소 10초) | 변경이 있을 때만 주기적으로 초안 자동 저장 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-072` | 자동 저장 일시 중지(드래그·타이핑 진행 중) | 사용자 조작 도중 저장 요청이 끼어들지 않도록 디바운스 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-073` | 충돌(409) 발생 시 자동 저장 즉시 중단 및 모달 안내 | 충돌 상태에서 반복 덮어쓰기 시도 원천 차단 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-074` | 브라우저 세션 스토리지 비상 백업 | 네트워크 단절·새로고침 시 미저장 패치 복구 제안 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-075` | 부분 저장 결과 요약 배너(GAP-4) | layout 성공 / 정답 실패 등 단계별 상태와 재시도 버튼 제공 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-076` | 리비전 히스토리 사이드 패널 | 이전 저장 리비전 목록 열람 및 특정 시점 비교/복원 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-077` | Studio 커밋 사유 입력 모달(1,000자 카운터) | 리비전 제출 시 사유 작성 및 글자 수 실시간 표시 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-078` | 동일 문항 다중 탭 열림 경고(BroadcastChannel) | 같은 브라우저에서 두 탭으로 동시 편집 시 사전 주의 안내 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-079` | 저장 중 캔버스 입력 잠금 또는 큐잉 | 저장 직후 상태 불일치 방지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `EDT-080` | 저장 완료 시 최신 version/revision/digest 동기화 | 연속 저장 시 거짓 409 충돌 방지 | `ED-06` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

### 편집기 성능·안정성·오류 격리 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `EDT-081` | 200슬롯 최대 한도 문항 60fps 드래그 성능 | 레이어 캐싱·선택적 리렌더로 대규모 문항에서도 버벅임 없음 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-082` | React 오류 경계(Error Boundary) 캔버스 격리 | 특정 도형·위젯 렌더 오류 시 JSON 백업 다운로드 및 안전 복구 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-083` | 불필요한 Konva 레이어 전체 재그리기 차단 | 배경·정적 도형 레이어와 활성 선택/가이드 레이어 분리 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-084` | 수식/이미지 비동기 로드 후 바운딩 재계산 | KaTeX/이미지 로드 완료 시 트랜스포머 박스 크기 자동 갱신 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-085` | 대용량 PNG 원본 비교 시 지연 로딩 | 비교 패널을 열 때만 고해상도 원본 이미지 로드 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-086` | 메모리 누수 방지(언마운트 시 리스너·WebGL 정리) | 문항 전환 반복 시 이벤트 리스너·타이머·3D 컨텍스트 완전 해제 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-087` | 에디터 진단 로그(버그 제보용 스냅샷) 내보내기 | 현재 문항 ID, 패치, 계약 위반 목록을 민감정보 제외 후 복사 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-088` | TypeScript strict 타입 검사 0오류 유지 | editor_next tsc --noEmit CI 상시 통과 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-089` | 브라우저 호환성(Chrome/Edge/Safari) | 주요 데스크톱 브라우저에서 Konva·단축키·수식 동일 동작 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `EDT-090` | 컴포넌트 단위 프론트 테스트 하네스 | 핵심 경계 계약·단축키·패치 변환 로직을 Node 테스트로 상시 검증 | `ED-09` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

## 10. [ANS] 정답 6종·공간 슬롯·학생 미리보기 채점 (90개)

### 정답 방식 6종 영속화 및 채점 (ED-08) (10개 · 명세 7. 합격 기준 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-001` | 단답형(short_answer) 저장 및 채점 | 00469, 002835 수치·단위 분리 단답 응답 저장 및 정오 판정 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-002` | 객관식(multiple_choice) 단일 선택 저장 및 채점 | 008631, 006619, 003226 2~5지선다 선택지 ID 기준 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-003` | 복수 선택(multi_select) 집합형 저장 및 채점 | 002917, 003055, 000727 순서 무관 정답 집합({가,나,다,마}) 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-004` | OX 선택형(ox_choice) 저장 및 채점 | 007866 O/X 선택지 저장 및 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-005` | 다중 빈칸(blanks) 공간 슬롯 저장 및 채점 | 02135 세로셈 5칸, 002782 표 2칸, 002817 말풍선 4칸 개별 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-006` | 조작·작도형(interactive) 위젯 상태 채점 | 007866 조각 맞춤, 색칠, 수직선·좌표 작도 결과 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-007` | 배치 수정 후 6종 채점 불변 검증(ED-08) | 도형·빈칸 이동 후 학생 미리보기에서 정답 통과·오답 거절 유지 | `ED-08` | `P0-core` | `implemented` | `PASS` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-008` | 정답 검수 패널 6종 전용 편집 폼 | 에디터 우측 패널에서 유형별 정답·단위·허용 오차 직관 편집 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-009` | 학생 미리보기 테스트 답안 원클릭 검증 | 검토자가 정답·오답을 즉시 입력해 채점 결과 확인 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |
| `ANS-010` | 미지원 응답 유형 저장 전 계약 차단 | 정의되지 않은 problem_type 또는 빈 정답 구조 차단 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_00469, S3_초등_4_007866 |

### 인라인 괄호 선택·시각 선택지·복합 단답 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-011` | 인라인 괄호 선택 `( 가 , 나 )` 응답·채점 | 008745, 007974, 007711 문장 내 다중 인라인 선택 각각 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-012` | 시각 선택지(4선 표기·전개도·도형) 클릭 응답 | 009171, 007359, 010000, 000727 그래픽 카드 자체를 선택지로 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-013` | 캐릭터 말풍선 카드 선택 응답 | 008728 진경/현진, 007483 민영/두준 인물 카드 선택 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-014` | 번호 없는 수식 박스 선택 응답 | 008540 4개 수식 카드 중 정답 식 선택 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-015` | 식과 답 2줄 분리 채점 | 00469 풀이 식 동치 판정(3+5=8 ≡ 5+3=8) + 최종 수치 답 별도 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-016` | 복합 구조 정답(중심 좌표 + 반지름) 채점 | 006843 순서 쌍(-1, 2)과 스칼라(3) 결합 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-017` | 유한 집합 나열 정답(순서 무관) 채점 | 001540 '-2, -1, 0'과 '0, -2, -1' 동일 정답 인정 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-018` | 말풍선 내부 인라인 빈칸 4개 개별 채점 | 002817 대화문 속 4개 빈칸의 위치별 정오 판정 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-019` | 소문항 (1)(2) 부분 점수 및 개별 정오 | 008745, 007711, 000652 소문항별 독립 채점 결과 집계 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |
| `ANS-020` | 선택지 셔플 시 ID 기반 불변 채점 | 선지 순서가 섞여도 원래 정답 ID로 정확히 채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_elem_3_008745, S3_초등_4_007974 |

### 수식·분수·대수 동치 채점 엔진 (10개 · 명세 6. MCP 생성 결과 요구사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-021` | 정수·소수 수치 동치 채점 | 0.50 ≡ 0.5, +3 ≡ 3 등 수학적 동치 정규화 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-022` | 분수·대분수·가분수 동치 정책 선택 | 문항별 기약분수 필수 / 대분수 필수 / 동치 허용 규칙 설정 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-023` | 유리식·다항식 심볼릭 동치 채점 | 007075 (5x-3)/(x(x-3)(x+5)) 인수 순서 무관 동치 정답 인정 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-024` | 근호 간략화(2√5 vs √20) 정책 설정 | 003226 근호 밖 추출 및 분모 유리화 필수 여부 설정 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-025` | 전각 숫자·공백·쉼표 입력 자동 정규화 | 모바일/한글 IME 오타(전각 숫자, 여분 공백) 안전 정제 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-026` | 단위 중복 입력 허용/제거 보정 | 입력칸 옆에 %·cm²가 있는데 학생이 '50%' 입력 시 '50' 보정 옵션 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-027` | 측정·작도 허용 오차(±ε) 채점 | 각도기·자·어림 문항의 허용 오차 범위 설정 및 채점 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-028` | 순서 쌍(좌표) 순서 민감 채점 | (-1, 2)와 (2, -1)을 엄격히 구분 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-029` | 음수·부등호·구간 표기 동치 채점 | x < 1과 1 > x 동치 판정 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |
| `ANS-030` | CAS 심볼릭 채점 타임아웃 샌드박스 | 비정상 수식 입력 시 서버 무한 연산 방지 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_중등_3_003131 |

### 공간 입력 슬롯 UX 및 접근성 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-031` | 세로셈 자리별 1글자 입력 및 우→좌 자동 이동 | 02135 일의 자리 입력 후 자동으로 십의 자리·받아올림 이동 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-032` | 표 셀 내 입력칸 Tab 행→열 이동 | 002782 밑면 → 옆면 셀 순서대로 자연 포커스 이동 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-033` | 도형 내 작은 입력칸 모바일 확대 팝오버 | 축소된 도형 안 빈칸 탭 시 가독성 높은 입력 보조 제공 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-034` | 모바일 수학 전용 가상 키패드 | 분수·근호·지수·음수·소수점·x·y 빠른 입력 키패드 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-035` | 장식 빈칸(□) 포커스·입력 원천 차단 | 002780, 008631 장식 □는 클릭·Tab 대상에서 완전 제외 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-036` | 빈칸별 정오표(O/X) 및 정답 오버레이 | 제출 후 각 빈칸 바로 위에 맞음/틀림과 정답 표시 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-037` | 최대 입력 길이·허용 문자 가드 | 한 자리 빈칸에 여러 자리 입력 방지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-038` | 입력칸-단위 줄바꿈 분리 방지 | 빈칸과 옆 단위(개, %, cm², °)가 한 덩어리로 유지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-039` | 입력 오류(미입력·형식 오류) 슬롯 인라인 안내 | 빈칸이 비어 있을 때 해당 슬롯으로 스크롤 및 안내 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |
| `ANS-040` | 키보드 전용 전체 문항 풀이 완료 가능 | 마우스 없이 키보드만으로 모든 응답·제출 완료 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | P3_1_01_00040_02135, S3_초등_6_002782 |

### 정답 검수·독립 검산 워크플로 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-041` | Semantic vs Solvable 정답·단위·해설 일치 검사 | 002777, 002778 해설 불일치 같은 괴리를 검수 패널에 즉시 경고 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-042` | 독립 풀이 검산 결과 대조 표시 | 저작 정답과 의미 모델 독립 검산 결과를 나란히 비교 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-043` | 객관식 정답 누락·중복 선지 자동 차단 | 선지 중 정답이 없거나 동치 오답이 중복된 경우 저장 경고 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-044` | 지문 요구 단위 vs 정답 단위 불일치 검사 | 지문 '넓이(cm²)'와 정답 단위 불일치 검출 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-045` | 검수 완료 체크리스트(정답/단위/해설/시각) | 검토자가 4항목을 확인한 뒤 승인 상태로 전환 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-046` | 오답 패턴(매력적 오답) 오개념 코드 태깅 | 007483 '이 점 육십삼' 등 대표 오개념 코드 연결 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-047` | 정답 비노출(학생 번들 격리) 자동 검증 | 미리보기/배포 번들에 정답·해설 문자열 누출 0건 검사 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-048` | 다중 정답·복수 허용 답안 관리 | 예: 1/2와 0.5를 모두 허용해야 하는 문항의 대체 정답 목록 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-049` | 검수 반려 사유 구조화 및 슬롯 앵커 연결 | 반려 사유를 특정 슬롯 ID에 연결해 작성자가 즉시 수정 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |
| `ANS-050` | 정답 변경 시 자동 회귀 채점 재실행 | 정답 수정 시 저장된 test_answer 및 반례 오답 자동 재채점 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_초등_6_002778 |

### 튜터 흐름(tutor_flow) 저작 및 연동 (ED-07) (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-051` | 튜터 흐름 최대 200단계 편집 UI | 단계 추가·삭제·순서 변경·미리보기 지원 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-052` | 배치·정답 저장 후 튜터 흐름 무손실 유지(ED-07) | 후속 layout/answer 저장 시 기존 튜터 단계 소실 0건 | `ED-07` | `P1-essential` | `implemented` | `PASS` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-053` | 튜터 단계별 캔버스 슬롯 하이라이트 지정 | 각 풀이 단계에서 강조할 도형·수식·보기 슬롯 ID 연결 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-054` | 통분·인수분해·완전제곱식 단계 템플릿 | 004536, 007075, 006843 대표 단계별 풀이 템플릿 제공 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-055` | 오답 유형별 분기 힌트 단계 설정 | 학생이 특정 오답을 입력했을 때 맞춤 힌트 단계로 유도 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-056` | 튜터 단계 참조 슬롯 삭제 시 깨짐 경고 | 튜터 흐름이 참조하는 슬롯을 캔버스에서 지울 때 경고 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-057` | 튜터 단계 수식·그림 미리보기 | 에디터에서 학생이 보게 될 단계별 힌트 화면 즉시 재생 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-058` | 튜터 단계 3D 카메라 북마크 연동 | 입체도형 튜터 단계에서 최적 관찰 각도로 자동 회전 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-059` | 튜터 흐름 JSON 스키마·길이(200단계) 검증 | 저장 전 구조 오류 및 한도 초과 사전 차단 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |
| `ANS-060` | 해설 텍스트 ↔ 튜터 흐름 초안 자동 분할 보조 | 기존 단계별 해설에서 튜터 단계 초안 생성 보조 | `ED-07` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_초등_5_004536, S3_고등_1_007075 |

### 학생 미리보기('앱처럼 풀어보기') 일치성 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-061` | @modu/student-renderer 단일 원본 렌더링 | 에디터 미리보기·검토앱·학생앱이 동일한 공개 export 컴포넌트 사용 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-062` | 편집 즉시 미리보기 반영(Hot Preview) | 캔버스 패치 적용 직후 저장 전에도 학생 화면 변화 확인 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-063` | 미리보기 360px/768px/1200px 전환 | 모바일·태블릿·데스크톱에서 입력칸·도형·선지 동작 확인 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-064` | 미리보기 내 실제 채점·정오표·해설 확인 | 정답 입력→통과, 오답 입력→거절 및 해설 펼침 검증 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-065` | 미리보기 내 교구 상호작용(3D/각도기/색칠) 테스트 | 학생과 동일한 터치·드래그 동작을 에디터 안에서 바로 시험 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-066` | 미리보기 모드에서 편집 단축키 완전 차단 | 풀이 입력 중 V/R/Delete 등 에디터 단축키 오동작 방지 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-067` | 미리보기 초기화(다시 풀기) 버튼 | 여러 오답/정답 시나리오를 반복 테스트하기 위한 즉시 리셋 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-068` | 미리보기-학생앱 의미·입력 대상 100% 일치 | 렌더러 JSON 기반 동일 입력 ID·동일 채점 결과 보장 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-069` | 미리보기 정답 힌트/디버그 오버레이 토글 | 검토 시 슬롯 ID와 바인딩된 정답 키를 선택적 오버레이 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `ANS-070` | 미리보기 오류 발생 시 에디터로 안전 복귀 | 렌더러 예외가 에디터 편집 상태를 날리지 않도록 격리 | `ED-08` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 응답 상태·임시저장·오프라인 풀이 연계 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-071` | 학생 입력 초안 자동 임시 저장 | 풀이 도중 이탈 시 입력값 복원 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-072` | 미완료 빈칸 제출 전 안내 | 일부 빈칸 미입력 시 해당 빈칸으로 포커스 유도 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-073` | 제출 페이로드 슬롯 ID 표준 맵 | 단답·객관식·빈칸·교구 상태를 통일된 JSON 맵으로 제출 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-074` | 오답 재도전 시 틀린 슬롯만 비우기 | 맞은 빈칸은 유지하고 틀린 빈칸만 재입력 지원 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-075` | 풀이 필기(낙서장) 레이어 분리 | 손글씨 계산이 응답 슬롯 터치를 방해하지 않음 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-076` | 문항별 풀이 시간·수정 횟수 계측 | 학습 진단을 위한 시도 메타데이터 수집 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-077` | 오프라인 풀이 로컬 큐 및 재연결 동기화 | 네트워크 단절 환경에서도 풀이 진행 후 안전 동기화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-078` | 접근성 aria-live 채점 결과 음성 알림 | 제출 직후 정오 결과를 스크린리더로 안내 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-079` | 채점 결과 개념/성취기준 숙달도 연계 | 정오 데이터를 진단 분류 코드와 연결 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-080` | 채점 결정론 회귀 테스트 묶음 | 동일 입력·문항에서 항상 동일한 채점 결과 보장 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

### 정답·채점 보안 및 확장성 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `ANS-081` | 학생용 번들에서 정답·해설 완전 제거 검증 | 빌드·배포 파이프라인에서 정답 키 잔존 시 배포 차단 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-082` | 서버 측 격리 채점 및 위변조 방지 | 클라이언트 제출값을 서버에서 원본 solvable 기준으로 재채점 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-083` | 서술형 핵심 키워드·식 루브릭 채점 확장 | 향후 서술형 문항 지원을 위한 루브릭 데이터 계약 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-084` | 시드 기반 동형 문항 정답 동적 검증 | 숫자 변형 시 정답·오답 선지 자동 재계산 검증 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-085` | 채점기 버전 관리 및 이력 보존 | 채점 규칙 업데이트 시 과거 제출 기록 호환 유지 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-086` | 채점 예외·오류 시 NOT_CHECKED 격리 | 채점기 오류가 오답으로 오판되지 않도록 안전 처리 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-087` | 다국어 텍스트 정답 정규화(로캘 소수점) | 우크라이나어 '3,14' 입력을 수치 3.14로 동치 채점 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-088` | 대량 문항 test_answer 일괄 회귀 실행 | 엔진 변경 시 전체 번들의 test_answer 자동 채점 통과 확인 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-089` | 채점 지연 50ms 이하 최적화 | 단순 수치·집합 채점의 즉각 응답 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `ANS-090` | 정답 계약 위반 사례 자동 이슈 리포트 | 감사에서 발견된 정답 불일치 문항 목록화 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

## 11. [REV] 원본 PNG 대조·검토·반응형·다국어·접근성 (80개)

### 원본 PNG 대조·시각 검토 워크플로 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-001` | 원본 PNG ↔ Konva 캔버스 나란히 비교 뷰 | 에디터 안에서 원본 PNG와 편집 화면을 좌우 병렬 대조 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-002` | 원본 PNG 반투명 오버레이 비교(투명도 슬라이더) | 도형 비율·위치 정합성을 캔버스 위 오버레이로 정밀 대조 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-003` | 원본 PNG 확대·크롭 참조 창 | 긴 원본 이미지에서 도형 영역만 확대해 고정 참고 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-004` | 원본 누락 도형(002794 마름모 유형) 체크리스트 | 원본에 있는 핵심 도형이 캔버스에 빠지지 않았는지 시각 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-005` | 의도된 차이(해설 제거·모바일 재배치) 구분 표기 | 정답·해설 생략 등 정당한 차이를 결함으로 오분류하지 않음 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-006` | 시각 결함 유형 코드 기록(잘림/겹침/누락/오식/오답) | 검토 반려 시 결함 유형을 구조화해 통계·개선에 활용 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-007` | 자동 점수만으로 시각 검토 대체 금지 정책 | auto_score 100점이어도 시각 검토 전 draft 상태 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-008` | 미리보기 PNG 누락 시 SVG/에디터 URL 폴백 | 시각 대조 경로가 끊기지 않도록 대체 수단 제공 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-009` | 검토 큐(다음/이전 문항) 키보드 순차 검수 | 수십 개 문항을 빠르게 넘기며 원본 대조·승인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |
| `REV-010` | 40건 대표 PNG 카탈로그 지속 확장(100→500→2000) | 층화 표본 확대에 따라 원본 관찰 기록을 체계적으로 누적 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002794, S3_초등_6_002777 |

### 반응형 레이아웃·뷰포트 일치 검토 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-011` | MathDocument.flow(360 / 1200) 뷰포트 검증 | 모바일 360px 비율 유지 축소 및 데스크톱 1200px 비확대 보장 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-012` | 2단(지문 좌+도형 우) → 1단(상하) 전환 검토 | 003226, 006619, 007191, 002187 모바일 전환 시 가독성 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-013` | 병렬 2열 그래픽/소문항 → 1열 스택 검토 | 007711 두 그래프, 000652 (1)(2) 도형 모바일 스택 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-014` | 가로 오버플로 0px 자동 검사 | 360px~1440px 모든 폭에서 페이지 가로 스크롤 없음 검증 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-015` | 텍스트 잘림(clipping)·요소 겹침 자동 감지 | scrollWidth > clientWidth 및 바운딩 박스 교차 검출 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-016` | 긴 수식 가로 스크롤 안전 래퍼 검토 | 007075 유리식 등 긴 수식이 레이아웃을 깨뜨리지 않음 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-017` | 도형 내 입력칸 모바일 최소 크기(44px) 검토 | 축소된 캔버스에서도 터치 입력 가능 여부 점검 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-018` | 선지 격자(5열→2열→1열) 자동 전환 검토 | 008631, 006619, 000727 선지 폭에 맞춘 열 수 전환 확인 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-019` | 화면 회전(세로↔가로) 무손실 재배치 | 태블릿 회전 시 입력값·스크롤 위치 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |
| `REV-020` | 360px/1200px 자동 스크린샷 회귀 비교 | 대표 문항의 모바일·데스크톱 렌더링 시각 회귀 점검 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_고등_1_006619, S3_중등_3_003226 |

### 다국어(ko/uk/en) 검토 및 현지화 일관성 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-021` | 한국어 원문 ↔ 우크라이나어 나란히 비교 편집 | 원문과 번역본을 2분할로 대조하며 줄바꿈·배치 검토 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-022` | 번역문 길이 확장(1.5~2배) 겹침 0건 검사 | 긴 번역문에서도 지문·보기·말풍선·선지 겹침 차단 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-023` | 다국어 폰트 글리프(한글·키릴·라틴·수식) 일치 | 깨진 글자(□) 없이 조화로운 폰트 스택 적용 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-024` | 로캘별 단위·소수점·선지 기호 검토 | cm/см, 3.14/3,14, ①/A) 현지화 일관성 확인 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-025` | 번역 시 수학적 수치·정답 불변 검증 | 언어 변경으로 정답·도형 치수가 바뀌지 않았는지 검사 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-026` | 미번역 원문 문자열 잔존 자동 경고 | 타깃 언어 문항에 한국어가 남아있으면 검토 경고 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-027` | 언어 전환 시 동일 문항·슬롯 포커스 유지 | 검토자가 ko↔uk 전환하며 동일 영역 즉시 비교 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-028` | 현지화 오버라이드 수리·감사 연동 | 다국어 산출물 손상 여부를 일괄 감사 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-029` | 다국어 학생 미리보기 채점 검증 | 현지화된 문항에서 로캘 입력으로 채점 통과 확인 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-030` | 다국어 검토 승인 상태 언어별 독립 관리 | 한국어 승인과 우크라이나어 승인을 별도 추적 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 검토앱(VITE_TEST_REVIEW_MODE) 연계 (10개 · 명세 1. 목적과 범위 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-031` | 검토앱과 에디터 미리보기 동일 렌더러 사용 | 두 환경의 시각·입력 표현 차이 0건 유지 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-032` | 배정된 리비전·정답·해설 안전 열람 | 검토자 권한으로만 정답·해설 및 리비전 메타 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-033` | 검토용 정적 파일과 학생용 산출물 엄격 분리 | 검토 전용 데이터가 학생 배포 번들에 혼입되지 않음 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-034` | 검토앱에서 에디터 특정 문항으로 원클릭 이동 | 결함 발견 시 해당 리비전을 editor_next에서 즉시 열어 수정 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-035` | 검토 상태(미검토/수정요청/승인/반려) 동기화 | Studio 승인 파이프라인과 실시간 상태 연동 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-036` | 문항별 자동 계약 점수(auto_score) 배지 표시 | 검토 우선순위 정렬을 위한 계약 통과 여부 표시 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-037` | 원본 PNG vs 렌더 결과 빠른 토글(스페이스바) | 검토 속도 향상을 위한 키보드 오버레이 토글 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-038` | 검토 코멘트 슬롯 좌표 핀(Pin) 기록 | 문제 있는 도형·라벨 위치에 핀을 찍어 수정 요청 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-039` | 일괄 승인 전 필수 검사(PASS) 게이트 | FAIL/ERROR 상태 문항의 실수 승인 차단 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-040` | 검토 이력 감사 로그(검토자·시각·리비전) | 배포 전 승인 근거 추적성 보장 | `ED-08` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 렌더링·폰트·시각 품질 표준화 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-041` | DESIGN.md 타이포·색상·간격 토큰 100% 준수 | 하드코딩 스타일 제거 및 공통 디자인 토큰 적용 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-042` | KaTeX 수식 폰트와 본문 한글 기준선 정렬 | 인라인 분수·근호·지수가 본문과 자연스럽게 어울림 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-043` | SVG 수직/수평선 선명화 및 점선 비율 유지 | 격자·축·은선 점선이 축소 화면에서도 선명 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-044` | 웹폰트 로드 완료(FOUT) 후 텍스트 폭 재측정 | 폰트 지연 로딩으로 인한 Konva/DOM 줄바꿈 오차 제거 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-045` | 오프라인 로컬 폰트 번들링 | 인터넷 연결 없는 오프라인 작성 환경에서도 동일 서체 렌더링 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-046` | 색각 이상 배려 팔레트 검증 | 적록 색약 환경에서도 그래프·도형 영역 구분 가능 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-047` | 인쇄(@media print)·PDF 300dpi 벡터 품질 | 시험지 인쇄 시 수식·도형 계단현상 없음 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-048` | 브라우저(Chrome/Safari/WebView) 시각 일관성 | iOS/Android 학생 앱과 데스크톱 에디터 표현 일치 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-049` | CLS(레이아웃 흔들림) 최소화 | 이미지·수식 로드 중 화면 튐 방지 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |
| `REV-050` | 렌더러 스냅샷 시각 회귀 기준선 유지 | 공통 렌더러 변경 시 대표 문항 시각 회귀 검출 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | S3_중등_3_003131, S3_중등_3_003226 |

### 접근성·포용적 학습 UI 검토 (10개 · 명세 8. 빈틈과 결정 필요 사항 · GAP-7)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-051` | 키보드 포커스 링(Focus Ring) 명확 가시성 | 모든 버튼·선택지·빈칸에 뚜렷한 포커스 표시 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-052` | 스크린리더 읽기 순서 검증(reading_order) | 논리적 발문→자료→입력→제출 낭독 순서 확인 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-053` | 모든 삽화·도형 대체 텍스트(alt) 검수 | 시각 정보 누락 없는 대체 텍스트 작성 여부 확인 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-054` | 고대비 모드·200% 확대 가독성 검수 | 저시력 학습자 환경에서 잘림·겹침 없음 확인 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-055` | 감속 모션(prefers-reduced-motion) 준수 | 3D·전개도·전환 애니메이션 자동 감속 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-056` | 터치 타깃 최소 44px 및 간격 8px 검수 | 초등 저학년 태블릿 터치 오입력 방지 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-057` | 부정어('아닌') 밑줄+굵게 이중 강조 | 시각적 놓침 방지 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-058` | 오류 메시지 명확한 한국어 안내 | 기술 코드 대신 학생/저작자가 이해하는 안내문 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-059` | 색상 외 기호/라벨 병행 정오표(O/X) | 초록/빨강 색상만으로 정오를 구분하지 않음 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |
| `REV-060` | 접근성 자동 검사(axe-core 등) CI 연계 | 렌더러 컴포넌트 기본 접근성 위반 사전 차단 | `ED-08` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588 |

### 원본 자산·인덱스·분류 품질 관리 (10개 · 명세 2. 구성과 데이터 흐름 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-061` | 원본 PNG 15,204건 SQLite 인덱스 무결성 | 원본 추가·이동·삭제 후 build_source_index.py 일괄 갱신 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-062` | 중학교 학년 빈값(8,139건) 경로 보완 출처 표기 | classification_origin='folder'로 인덱스 누락 보완 명시 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-063` | 폴더 분류 vs 실제 문항 내용 불일치 태깅 | 007769, 002808처럼 폴더명과 실제 유형이 다른 사례 분리 기록 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-064` | 원본 PNG SHA-256 무결성 체크섬 | 원본 이미지 손상·임의 교체 자동 감지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-065` | 오프라인 초안 input.png ↔ 원본 PNG 바이트 대조 | 초안 작성 기준 원본이 최신 원본과 일치하는지 검증 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-066` | 원본 없음(missing) 초안 자동 격리 | 인덱스에 없는 고아 초안을 PASS에서 제외 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-067` | 학년·유형·단원 층화 표본 추출기(sample) | 폴더 편향 없이 100/500/2,000 표본 균형 추출 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-068` | 원본 이미지 저작권·이용 권한 준수 표기 | 외부 유출 방지 및 승인 범위 내 사용 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-069` | 판독 불가·손상 PNG 별도 큐 관리 | 해상도 부족·잘림 원본 목록화 및 재수집 요청 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |
| `REV-070` | 인덱스 스트리밍 조회(전체 덤프 금지) | 필요 문항만 단건·배치 조회해 컨텍스트 효율 확보 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007769, S3_초등_6_002808 |

### 검토 생산성·리포트·대시보드 (10개 · 명세 7. 합격 기준 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `REV-071` | 학년·단원별 작성/검토/승인 진척률 집계 | 15,204건 중 image_only / draft / PASS / FAIL 현황 시각화 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-072` | 오류 유형별 파레토(상위 빈도) 집계 | 어떤 계약 위반·시각 결함이 가장 많은지 우선순위 산출 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-073` | 파일럿 50~100문항 기존 vs 신규 모델 비교 리포트 | 전면 전환 전 오류 감소 실증 데이터 산출 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-074` | 미확인(NOT_CHECKED) 비율 투명 공개 | 분모에서 미확인 문항을 숨기지 않는 정직한 지표 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-075` | 검토자별 처리량·반려율·재수정률 추적 | 품질 병목 구간 파악 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-076` | 특정 기능(feature_id) 사용 문항 필터링 | 엔진 수정 시 영향받는 문항만 모아 집중 검토 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-077` | 감사 리포트 examples/problems 외부 저장 강제 | 원본 자료 폴더 오염 원천 방지 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-078` | 감사 리포트 JSON/Markdown 자동 출력 | PR·릴리스 보고서에 바로 첨부 가능한 요약 생성 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-079` | 시각 검토 완료 스냅샷 아카이브 | 승인 시점의 미리보기 이미지를 감사 증빙으로 보존 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |
| `REV-080` | 주간 품질 회귀 추세 알림 | 회귀 통과율 하락 시 즉시 팀 알림 | `ED-01` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | — |

## 12. [QA] 합격 기준(ED-01~ED-10)·회귀 검증·감사·호환성 (90개)

### 합격 기준 ED-01 ~ ED-10 자동 회귀 스위트 (10개 · 명세 7. 합격 기준 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-001` | ED-01 무변경 저장 0패치 회귀 테스트 | editor-boundary-contracts.test.mjs 상시 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-002` | ED-02 전 도형 도구 이동·크기 왕복 테스트 | test_all_editor_tools_roundtrip_without_data_loss 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-003` | ED-03 추가·삭제·빌드 후 부활 방지 테스트 | test_build_endpoint_preserves_deleted_blank_answer_slot_override 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-004` | ED-04 fast 신규 텍스트·정답칸 추가 빌드 테스트 | test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-005` | ED-05 선행 fast override + 후속 group 병합 테스트 | test_layout_patch_group_with_prior_fast_override_preserves_position 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-006` | ED-06 동시 초안 저장 단일 승리·409 충돌 테스트 | test_concurrent_saves_for_one_draft_accept_only_one_expected_version 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-007` | ED-07 후속 배치·정답 저장 시 튜터 흐름 보존 테스트 | test_tutor_flow_survives_subsequent_layout_and_answer_saves 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-008` | ED-08 정답 6종 영속화·학생 미리보기 채점 테스트 | test_all_six_answer_modes_persist_and_grade_in_student_preview 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-009` | ED-09 손상 산출물 Fail-Fast 무결성 가드 테스트 | test_fail_fast_integrity_guard_blocks_corrupted_artifacts 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |
| `QA-010` | ED-10 수동 편집 후 구버전 MCP 재작성 409 테스트 | test_studio_author_rejects_stale_version_after_manual_layout_edit 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007331, S3_초등_4_007866 |

### 문서 모델·전수 감사 회귀 스위트 (10개 · 명세 5. 저장 계약과 불변조건 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-011` | MathDocument 왕복·paint/reading 순서 분리 테스트 | test_document_roundtrip 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-012` | MathDocument 위젯 등비 확대·반례 거부 테스트 | test_widget_edit 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-013` | MathDocument 위젯 위치 이동·SVG 투영 테스트 | test_widget_move_and_svg_scene 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-014` | MathDocument 7종 무효 문서 거부 테스트 | test_invalid_document(orphan/duplicate/order/decorative/deleted/id/unknown) | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-015` | MathDocument 선택지·외부 정답 바인딩 테스트 | test_choices_and_external_answer 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-016` | 005588 비대화형 보조선 예외·누락 입력 거부 테스트 | test_unlisted_graphic_edges_only 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-017` | MathDocument flow(360/1200) 반응형 뷰포트 테스트 | test_flow_and_viewport 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-018` | 인벤토리·중학교 경로 보완·층화 표본 테스트 | test_inventory_and_sample 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-019` | 002777/002778 Semantic-Solvable 불일치 검출 테스트 | test_bundle_answer_mismatch 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-020` | 120벌 전수 감사(왕복·렌더러·흐름·위젯편집) 실행 | scripts/audit_math_documents.py 정기 실행 및 결과 보존 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |

### MCP·컴파일러·저작 계약 회귀 스위트 (10개 · 명세 6. MCP 생성 결과 요구사항 · GAP-6)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-021` | 오프라인 MCP stdio 작성·재열기·배치 테스트 | packages/problem-bank-mcp/studio.test.mjs 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-022` | Studio MCP 교사 권한 스코프 격리 테스트 | studio.test.mjs 승인 도구 미노출 검증 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-023` | studio_stage_layout layer op 스키마 검증 테스트 | 6종 op(add/update/delete/group/ungroup/layer) 유효성 검증 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |
| `QA-024` | compile_author_spec 12종 프리셋 자동점수 100 테스트 | test_compile_author_spec_presets_expand_cleanly_with_100_auto_score 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-025` | prompt 단일 편집 가능 슬롯 계약 테스트 | test_prompt_is_editable_exactly_once 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-026` | author_contracts·prompt_contracts 규칙 테스트 | tests/test_author_contracts.py 전수 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-027` | 정사각형·직사각형 Component First 계약 테스트 | tests/test_math_contracts.py 전수 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-028` | 교차 계층 묶음 검증 테스트 | tests/test_core_pipeline.py 전수 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-029` | 프론트-백엔드 에디터 경계 계약 테스트 | tests/problem_bank/test_editor_boundary_contracts.py 전수 통과 | `ED-01` | `P0-core` | `implemented` | `PASS` | S3_초등_4_007866 |
| `QA-030` | MCP 빌드(tsc) 0오류 검증 | packages/problem-bank-mcp npm run build CI 통과 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_4_007866 |

### 실패 사례 계약화(Regression First) 프로세스 (10개 · 명세 7. 합격 기준 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-031` | 버그 발견 시 최소 재현 반례 테스트 선행 작성 | 수정 전 실패하고 수정 후 통과하는 최소 입력 테스트 고정 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-032` | requires / ensures / invariants 3분류 명시 | 모든 계약 규칙에 전제·결과·불변조건 구분 기록 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-033` | 문항 ID 하드코딩 예외 금지 정적 감사 | 특정 문항 ID만 우회하는 임시 분기 코드 차단 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-034` | 신규 작성 차단 vs 기존 문항 감사 결과 분리 | 신규 규칙 추가 시 기존 문항 감사 건과 신규 작성 건을 분리 보고 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-035` | 규칙 버전 태깅 및 반례 동시 등록 | 저작 규칙 변경 시 버전 번호와 반례 테스트 함께 추가 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-036` | 동일 기능 사용 문항 일괄 재검증 | 엔진·어댑터 수정 후 해당 기능 사용 전체 번들 재검사 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-037` | 미자동화 조건 검토 절차 명시 기록 | 자동화 불가 시각 조건은 검토 방법과 함께 NOT_CHECKED 기록 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-038` | 원본 PNG·DSL·기존 JSON 비파괴 원칙 | 회귀 테스트는 tmp_path에서만 쓰기 수행, 원본 불변 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-039` | 생성 변수 시드 고정 재현성 | 랜덤 파라미터 문항 버그 재현 시 시드 값 테스트에 고정 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |
| `QA-040` | PR 완료 보고 3요소(변경 기준·검증 결과·미확인) | 모든 PR에 계약 변경, 테스트 결과, 남은 미확인 사항 명시 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_005588, S3_초등_6_002777 |

### 1,000개 기능 레지스트리·추적성 자동 검증 (GAP-9) (10개 · 명세 8. 빈틈과 결정 필요 사항 · GAP-9)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-041` | 1,000개 기능 고유 ID·고유 명칭 무중복 테스트 | len == 1000, unique ID == 1000, unique name == 1000 검증 | `ED-01` | `P0-core` | `implemented` | `PASS` | — |
| `QA-042` | 항목별 구현·검증 상태 정확성(GAP-9) | 10개 묶음 일괄 상태 부여 금지, PASS는 실행 테스트 연결 항목만 허용 | `ED-01` | `P0-core` | `implemented` | `PASS` | — |
| `QA-043` | 근거 문항 ID SQLite 인덱스 실존 검증 | 레지스트리의 모든 source_problem_ids가 실제 examples/problems에 존재 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-044` | spec_section ↔ editor-next-spec.md 정합성 | 모든 기능이 기술명세 장(1~8장)과 정확히 연결 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-045` | ED-01~ED-10 및 GAP-1~GAP-10 추적 매핑 | 합격 기준·빈틈 항목별로 연결된 기능 목록 즉시 조회 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-046` | 40건 PNG 관찰 카탈로그 자동 동기화 | audit_math_documents.OBSERVATIONS와 PNG 근거 문서 단일 원본 유지 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-047` | 영역별 구현률·검증률·근거 확보율 자동 산출 | 레지스트리 재생성 시 최신 현황 표 자동 갱신 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-048` | 미구현 핵심(P0) 기능 우선순위 큐 추출 | GAP-1~GAP-7 해결에 필요한 P0 기능 목록 자동 필터링 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-049` | 레지스트리 JSON 스키마 무결성 테스트 | 필수 키·허용 enum·계약 4요소 누락 시 pytest 실패 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-050` | MCP 레지스트리 단일 원본 조회 연계 | 레지스트리 복제 없이 MCP·CI가 동일 JSON 파일 참조 | `ED-01` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

### 모노레포 경계·환경·배포 보호 검증 (10개 · 명세 1. 목적과 범위 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-051` | scripts/modu_monorepo.ps1 영향 단위 테스트 | 변경 단위와 공유 의존성 테스트 일괄 실행 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-052` | 앱 간 내부 코드 직접 import 금지 검사 | apps/mobile, editor_next가 @modu/student-renderer 공개 export만 사용 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-053` | schema/ 단일 원본 비복제 검사 | 데이터 계약 스키마 중복 사본 생성 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-054` | pytest .env 비읽기 및 원격 DB 쓰기 차단 | STORAGE_BACKEND != local 또는 원격 DB URL 시 테스트 실행 거부 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-055` | 운영 배포 민감 파일 보호 검사 | wrangler*.jsonc, Dockerfile, lockfile, publish workflow 무단 수정 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-056` | 비밀키·.env 실값·개인 데이터 커밋 차단 | 시크릿 스캔으로 민감 정보 유출 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-057` | 모듈 분리와 신규 기능 추가 PR 분리 원칙 | 대규모 구조 이동과 기능 변경 혼합 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-058` | Windows PowerShell / Linux CI 경로 호환 검증 | POSIX 슬래시 상대 경로 및 UTF-8 인코딩 일관성 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-059` | 패키지 lockfile·Node/Python 버전 정합성 | 개발·CI 환경 도구 버전 불일치로 인한 빌드 실패 방지 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-060` | 롤백 계획 및 원본 보존 검증 | 마이그레이션 전 기존 경로 폴백 및 복구 절차 검증 | `ED-09` | `P0-core` | `unimplemented` | `NOT_CHECKED` | — |

### 파일 변환·Open XML·SVG 호환성 검증 (10개 · 명세 2. 구성과 데이터 흐름 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-061` | Layout v1 무손실 왕복 직렬화 검증 | JSON 직렬화·재파싱 후 원본과 완전 일치 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-062` | Solvable v1/v1.1/v1.2/v1.3 다중 버전 호환 | 버전별 스키마 자동 판별 및 검증 통과 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-063` | SVG2 viewBox·좌표·네임스페이스 유효성 | 내보낸 SVG의 표준 규격 준수 확인 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-064` | SVG 외부 가져오기 XSS 정화 테스트 | 악성 script/onload 태그가 포함된 SVG 임포트 차단 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-065` | WordprocessingML(DOCX) 문서 블록 내보내기 검증 | 지문·보기·표·해설 블록의 Word 변환 정확성 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-066` | PresentationML/DrawingML(PPTX) 슬라이드 내보내기 | 도형·그룹·변환의 EMU 좌표 변환 정밀도 검증 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-067` | OMML(Office Math) 수식 양방향 매핑 테스트 | 분수·근호·지수·선분 윗줄의 OMML 변환 무손실 검증 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-068` | OpenXmlValidator 출력 패키지 규격 검사 | 생성된 PPTX/DOCX의 Open XML 스키마 적합성 검증 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-069` | 구버전 번들 2세대 하위 호환 회귀 테스트 | 과거 저장된 문항 번들이 최신 에디터에서 무오류 열림 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |
| `QA-070` | 오프라인 아카이브(.onswim) 체크섬 무결성 | 번들 내 모든 자산 해시 검증 | `ED-02` | `P2-extended` | `unimplemented` | `NOT_CHECKED` | S3_초등_6_002777, S3_중등_3_003226 |

### E2E 브라우저·성능·안정성 테스트 (10개 · 명세 4. Konva 편집 모델과 현재 기능 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-071` | Playwright E2E: 문항 열기→이동→저장→재열기 | 실제 브라우저에서 Konva 드래그·저장·새로고침 왕복 검증 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-072` | Playwright E2E: Shift+]·[ 단축키 US 자판 검증 | 실제 브라우저 키보드 이벤트로 맨 앞/맨 뒤 레이어 이동 검증 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-073` | Playwright E2E: 두 탭 동시 편집 409 충돌 검증 | 충돌 시 편집 문서 유지 및 사용자 선택 모달 동작 검증 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-074` | Playwright E2E: 학생 미리보기 6종 정답 입력·채점 | 실제 브라우저 입력으로 6종 정답 통과·오답 거절 검증 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-075` | Playwright E2E: 모바일 360px 뷰포트 오버플로 0px | 대표 문항 모바일 렌더링에서 잘림·가로 스크롤 0건 확인 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-076` | Playwright E2E: 세로셈·수모형 작성 모달 왕복 | 모달로 교구 생성→저장→재열기→학생 입력 전 구간 검증 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-077` | Konva 200슬롯 캔버스 프레임 시간 벤치마크 | 대형 문항 드래그·줌 시 60fps(16.6ms) 기준 측정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-078` | API 저장 지연(p95 < 200ms) 부하 벤치마크 | fast 패치 및 Studio draft PATCH 응답 시간 측정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-079` | 장시간 편집 메모리 누수 테스트 | 문항 50회 연속 전환 후 힙 메모리·WebGL 컨텍스트 안정 확인 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-080` | 하나복오피스·Rust/WASM 전환 사전 벤치마크 게이트 | 실측 병목 확인 후에만 공통 코어·WASM 도입 결정 | `ED-02` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |

### 장기 로드맵·마이그레이션 게이트 관리 (10개 · 명세 8. 빈틈과 결정 필요 사항 · —)

| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |
|---|---|---|---|---|---|---|---|
| `QA-081` | 1단계(핵심 안정화) 완료 게이트 | ED-01~ED-10 전수 PASS + GAP-1~GAP-4 정책 확정 및 구현 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-082` | 2단계(엔진 확장) 완료 게이트 | GAP-5(image/table/세로셈/path) + 주요 교구 + 다국어 검증 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-083` | 3단계(고급 기능) 완료 게이트 | 자동 라벨 충돌 회피·인쇄 조판·Open XML 어댑터·E2E 검증 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-084` | 4단계(장기 목표) 완료 게이트 | 2만 문항 규모 확장, 표본 2,000건 표현 가능률·품질 목표 달성 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-085` | 50~100문항 파일럿 비교 통과 전 전체 전환 금지 | 실제 오류 유형별 감소 수치 확인 후 점진 확대 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-086` | 미지원 문항 유형 기존 경로 안전 폴백 유지 | 신규 기능 미지원 시 기존 편집·렌더링 경로 무중단 유지 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-087` | 기능 폐기(Deprecated) 및 통합 관리 절차 | 중복 기능 정리 시 참조 ID 마이그레이션과 이력 보존 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-088` | 월간 대표 PNG 표본 감사(100→500→2,000건) | 기능 발견률 수렴 여부를 데이터로 추적 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-089` | 운영 배포 전 스테이징 스모크 테스트 | 승인된 절차와 롤백 계획 확인 후 배포 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
| `QA-090` | 기술명세 ↔ 코드 ↔ 테스트 동기화 감사 | 문서와 실제 구현 괴리 방지를 위한 정기 계약 감사 | `ED-01` | `P1-essential` | `unimplemented` | `NOT_CHECKED` | — |
