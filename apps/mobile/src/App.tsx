import { RocketBackToTop } from "@modu/student-renderer";
import React, { useEffect, useMemo, useState } from "react";
import { LanguageSelect, translateStudent, type StudentLocale } from "@modu/student-renderer";
import { LanguageToggleButton } from "./components/LanguageToggleButton";
import { AuthScreen } from "./screens/AuthScreen";
import { AssignmentsListScreen } from "./screens/AssignmentsListScreen";
import { AssignmentSolveScreen } from "./screens/AssignmentSolveScreen";
import { PracticeLearningScreen, type PracticeSessionContext } from "./screens/PracticeLearningScreen";
import { ProblemLibraryScreen } from "./screens/ProblemLibraryScreen";
import { StudentPreviewRoute } from "./screens/StudentPreviewRoute";
import { canAccessMode, getAllowedModes, resolveAppRole, type AppMode } from "./authorization/roles";
import { StudentApiClient, type AuthUser } from "./services/api";

const LazyReviewWorkspace = React.lazy(() => import("./screens/TestReviewWorkspace"));
const LazyAdminQualityDashboard = React.lazy(() => import("./screens/admin/AdminQualityDashboard"));
import { isStaticMode, isSupabaseStudentMode } from "./services/config";
import { STATIC_GUEST_USER, StaticStudentApiClient } from "./services/staticApi";
import { SupabaseStudentApiClient } from "./services/supabaseStudentApi";
import { getStorageItem, LOCALE_KEY, setStorageItem } from "./services/storage";

export interface AppProps {
  apiClient?: StudentApiClient;
}

export const App: React.FC<AppProps> = ({ apiClient }) => {
  const staticMode = isStaticMode() && !apiClient;
  const supabaseStudentMode = isSupabaseStudentMode() && !apiClient;
  const api = useMemo(
    () =>
      apiClient ??
      (staticMode
        ? new StaticStudentApiClient()
        : supabaseStudentMode
          ? new SupabaseStudentApiClient()
          : new StudentApiClient()),
    [apiClient, staticMode, supabaseStudentMode],
  );
  const isStandalonePreview = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("studentPreview") === "1";
    } catch {
      return false;
    }
  }, []);

  const [locale, setLocale] = useState<StudentLocale>("ko");
  const [problemLanguage, setProblemLanguage] = useState<StudentLocale>("ko");
  const [restoring, setRestoring] = useState(!isStandalonePreview && !staticMode);
  const [user, setUser] = useState<AuthUser | null>(staticMode ? STATIC_GUEST_USER : null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"public" | "assignments">("public");
  const [activeMode, setActiveMode] = useState<AppMode>("student");
  const [practiceCtx, setPracticeCtx] = useState<PracticeSessionContext | null>(null);
  const [activeAssignmentId, setActiveAssignmentId] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const appRole = useMemo(() => resolveAppRole(user, staticMode), [user, staticMode]);
  const allowedModes = useMemo(() => getAllowedModes(appRole), [appRole]);

  useEffect(() => {
    if (!canAccessMode(user, activeMode, staticMode)) {
      setActiveMode("student");
    }
  }, [user, activeMode, staticMode]);

  useEffect(() => {
    void Promise.all([getStorageItem(LOCALE_KEY), getStorageItem("student.problemLanguage")]).then(([saved, language]) => {
      const initial = saved === "uk" ? "uk" : "ko";
      setLocale(initial);
      const selected = language === "uk" || language === "ko" ? language : initial;
      setProblemLanguage(selected);
      if (!language) void setStorageItem("student.problemLanguage", selected);
    });
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const handleLocaleChange = (next: StudentLocale) => {
    setLocale(next);
    void setStorageItem(LOCALE_KEY, next);
  };

  useEffect(() => {
    if (isStandalonePreview || staticMode) return;
    api.setUnauthorizedHandler(() => {
      setUser(null);
      setActiveMode("student");
      setPracticeCtx(null);
      setActiveAssignmentId(null);
      setAuthNotice(translateStudent(locale, "loginExpired"));
    });
    let active = true;
    void api.restoreSession().then((restored) => {
      if (!active) return;
      setUser(restored);
      setRestoring(false);
    });
    return () => {
      active = false;
      api.setUnauthorizedHandler(null);
    };
  }, [api, isStandalonePreview, locale]);

  if (isStandalonePreview) {
    return (
      <div className="student-app-shell" data-mm-surface="student">
        <div className="student-topbar">
          <span className="student-brand">{translateStudent(locale, "appName")}</span>
          <LanguageToggleButton locale={locale} onChange={handleLocaleChange} />
        </div>
        <StudentPreviewRoute locale={locale} />
        <RocketBackToTop label={locale === "uk" ? "На початок" : "맨 위로"} />
      </div>
    );
  }

  return (
    <div className="student-app-shell" data-mm-surface="student">
      <header className="student-topbar">
        <div className="student-topbar-left">
          <span className="student-brand">{translateStudent(locale, "appName")}</span>
        </div>
        <details className="student-menu" onKeyDown={event => {
          if (event.key === "Escape") {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}>
          <summary aria-label={locale === "ko" ? "메뉴" : "Меню"}>
            <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 5h20M2 12h20M2 19h20" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </summary>
          <div className="student-topbar-right">
            {user && !staticMode && (
              <>
                <button
                  type="button"
                  className="student-btn small"
                  onClick={() => setRefreshTick((v) => v + 1)}
                >
                  {translateStudent(locale, "refresh")}
                </button>
                {allowedModes.length > 1 &&
                  allowedModes.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="student-btn small"
                      data-testid={`mode-switch-${mode}`}
                      aria-pressed={activeMode === mode}
                      onClick={() => setActiveMode(mode)}
                    >
                      {mode === "student" ? "학생" : mode === "review" ? "검토" : "관리자"}
                    </button>
                  ))}
                <button
                  type="button"
                  className="student-btn small"
                  data-testid="logout-btn"
                  onClick={() => {
                    void api.logout().then(() => {
                      setUser(null);
                      setActiveMode("student");
                      setPracticeCtx(null);
                      setActiveAssignmentId(null);
                      setAuthNotice(null);
                    });
                  }}
                >
                  {translateStudent(locale, "logout")}
                </button>
              </>
            )}
            <LanguageToggleButton locale={locale} onChange={handleLocaleChange} />
            {user && activeTab === "public" && !practiceCtx && activeAssignmentId === null && (
              <LanguageSelect locale={locale} value={problemLanguage} onChange={language => {
                setProblemLanguage(language);
                void setStorageItem("student.problemLanguage", language);
              }} />
            )}
          </div>
        </details>
      </header>

      <RocketBackToTop label={locale === "uk" ? "На початок" : "맨 위로"} />
      {restoring ? (
        <div className="student-empty">{translateStudent(locale, "loading")}</div>
      ) : !user ? (
        <AuthScreen
          api={api}
          locale={locale}
          notice={authNotice}
          onAuthenticated={(loggedIn) => {
            setUser(loggedIn);
            setAuthNotice(null);
          }}
        />
      ) : activeMode === "review" && canAccessMode(user, "review", staticMode) ? (
        <React.Suspense fallback={<div className="student-empty">{translateStudent(locale, "loading")}</div>}>
          <LazyReviewWorkspace />
        </React.Suspense>
      ) : activeMode === "admin" && canAccessMode(user, "admin", staticMode) ? (
        <React.Suspense fallback={<div className="student-empty">{translateStudent(locale, "loading")}</div>}>
          <LazyAdminQualityDashboard role={appRole} locale={locale} onExit={() => setActiveMode("student")} />
        </React.Suspense>
      ) : (
        <>
          {!staticMode && api.supportsAssignments && !practiceCtx && activeAssignmentId === null && (
            <nav className="student-tabs" role="tablist" aria-label={translateStudent(locale, "learningHome")}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "public"}
                className={`student-tab${activeTab === "public" ? " active" : ""}`}
                onClick={() => setActiveTab("public")}
              >
                {translateStudent(locale, "publicTab")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "assignments"}
                className={`student-tab${activeTab === "assignments" ? " active" : ""}`}
                onClick={() => setActiveTab("assignments")}
              >
                {translateStudent(locale, "title")}
              </button>
            </nav>
          )}

          <main className="student-main">
            {activeTab === "public" && activeAssignmentId === null && (
              <div hidden={Boolean(practiceCtx)}>
                <ProblemLibraryScreen key={problemLanguage} api={api} locale={locale} problemLanguage={problemLanguage}
                  active={!practiceCtx} onOpenProblem={setPracticeCtx} />
              </div>
            )}
            {practiceCtx ? (
              <PracticeLearningScreen
                api={api}
                locale={locale}
                initialContext={practiceCtx}
                problemLanguage={problemLanguage}
                onBack={() => setPracticeCtx(null)}
              />
            ) : activeAssignmentId !== null ? (
              <AssignmentSolveScreen
                api={api}
                assignmentId={activeAssignmentId}
                locale={locale}
                onBack={() => {
                  setActiveAssignmentId(null);
                  setRefreshTick((v) => v + 1);
                }}
              />
            ) : activeTab === "assignments" ? (
              <AssignmentsListScreen
                api={api}
                user={user}
                locale={locale}
                refreshTick={refreshTick}
                onOpenAssignment={(id) => setActiveAssignmentId(id)}
              />
            ) : null}
          </main>
        </>
      )}
    </div>
  );
};
