# Flutter 연동 이력

이전 백엔드 실행 안내와 진단 화면 설명을 함께 보존한다. 아래 명령과 Dart 파일 경로는 이전 앱에만 해당한다. 현재 앱은 [React와 Capacitor](../applications/README.md)를 사용한다.

## Flutter 앱 연결

개발 중에는 Django와 PostgreSQL만 Docker에서 실행하고 Flutter는 로컬에서 실행한다.
Flutter의 문제 목록/상세 화면은 Django API에서 원본 JSON을 읽고, 로그인한 사용자의
풀이 결과는 `/api/v1/attempts/`에 저장한다. API가 일시적으로 연결되지 않으면 앱에
번들된 기존 문제 파일을 오프라인 fallback으로 사용한다.

Windows 데스크톱에서 실행할 때:

```powershell
docker compose up --build -d
docker compose exec web python manage.py sync_problems
.\scripts\modu_monorepo.ps1 -Task setup
cd apps/mobile
flutter pub get
flutter run -d windows --dart-define=BACKEND_API_BASE_URL=http://127.0.0.1:8000
```

`setup`은 저장소 루트의 `examples`를 Flutter 패키지에 junction으로 연결한다. Git에서
무거운 문제 파일을 중복 관리하지 않으면서 오프라인 fallback asset을 빌드하기 위한
최초 1회 작업이다. GitHub Actions에서는 같은 연결을 Linux 심볼릭 링크로 자동 생성한다.

Chrome에서는 CORS 허용 목록과 일치하도록 개발 포트를 고정한다.

```powershell
flutter run -d chrome --web-port 3000 --dart-define=BACKEND_API_BASE_URL=http://127.0.0.1:8000
```

Android 에뮬레이터는 PC의 localhost를 가리키는 전용 주소를 사용한다.

```powershell
flutter run -d emulator-5554 --dart-define=BACKEND_API_BASE_URL=http://10.0.2.2:8000
```

## 6. Flutter 모바일 연동 가이드

### 6.1 서비스 구조
- `AuthService` (`apps/mobile/lib/services/auth_service.dart`):
  - 백엔드 `TokenAuthentication`과 통신.
  - 로그인 성공 시 DRF 토큰 및 사용자 프로필을 `SharedPreferences`에 안전하게 영구 저장.
- `BackendAttemptService` (`apps/mobile/lib/services/backend_attempt_service.dart`):
  - **오프라인 큐**: 네트워크 단절 시 시도 기록을 로컬 큐에 저장 후, 네트워크 복구 시 자동 동기화.
  - **서버 권위 채점**: 클라이언트가 보낸 임의의 판정값은 무시되며, 서버 응답의 `is_correct`로 채점 결과를 확정.
- `DiagnosticsService` (`apps/mobile/lib/services/diagnostics_service.dart`):
  - 5개 진단 엔드포인트와 통신하여 실시간 숙련도와 추천 문제 목록을 불러옴.

### 6.2 화면 구성
- `AuthScreen` (`apps/mobile/lib/screens/auth_screen.dart`):
  - 학생 로그인 및 회원가입 탭 UI 제공.
- `DiagnosticScreen` (`apps/mobile/lib/screens/diagnostic_screen.dart`):
  - **종합 요약 카드**: 전체 정확도, 총 풀이 수, 평가 개념 수
  - **맞춤 추천 문제 섹션**: "바로 풀기" 버튼 클릭 시 `ProblemSolveScreen`으로 즉시 라우팅
  - **강점 및 보완점 카드**: 색상 태그 및 점수 시각화
  - **개념·기능별 숙련도 게이지**: 진행 바 및 백분율 표시
  - **최근 7일 학습 활동 추이 차트**: 막대 그래프로 일자별 성취도 확인

---
