import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { unitTitle, translateStudent, type StudentLocale } from "@modu/student-renderer";
import { GradeCards } from "../components/GradeLightbox";
import { UnitLearningRoute } from "../components/UnitLearningRoute";
import { PracticeGoalCard } from "../components/PracticeGoalCard";
import { ListSkeleton } from "../components/LoadingSkeleton";
import { PracticeTypeFlow } from "../components/PracticeTypeFlow";
import { groupPracticeTypes, type PracticeTypeGroup } from "../services/practiceTypes";
import type { PracticeSessionContext } from "./PracticeLearningScreen";
import type {
  CatalogGrade,
  ProblemCatalogResponse,
  ProblemListItem,
  StudentApiClient,
  StudentClassroom,
} from "../services/api";

function gradeKey(grade: CatalogGrade["grade"]) {
  return grade === null || grade === "" ? "__OTHER__" : String(grade);
}

function gradeFilter(grade: string | null) {
  return grade === "__OTHER__" ? "null" : grade;
}

export interface ProblemLibraryScreenProps {
  problemLanguage?: StudentLocale;
  api: StudentApiClient;
  locale: StudentLocale;
  active: boolean;
  onOpenProblem: (ctx: PracticeSessionContext) => void;
}

export const ProblemLibraryScreen: React.FC<ProblemLibraryScreenProps> = ({
  api,
  locale,
  problemLanguage = locale,
  active,
  onOpenProblem,
}) => {
  const [classes, setClasses] = useState<StudentClassroom[]>([]);
  const [classroomId, setClassroomId] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<ProblemCatalogResponse | null>(null);
  const catalogReady = catalog !== null;
  const [selectedGrade, setSelectedGrade] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [problems, setProblems] = useState<ProblemListItem[] | null>(null);
  const [recent, setRecent] = useState<PracticeSessionContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const catalogRequest = useRef<symbol | null>(null);
  const lastRevisionRef = useRef<string | null | undefined>(undefined);
  const previouslyActive = useRef(active);
  const problemRequest = useRef(0);
  const levelHeading = useRef<HTMLHeadingElement>(null);
  const gradeHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const hasProblems = problems !== null;
  const showingUnit = selectedCategory !== null;
  const showingGradeUnits = selectedGrade !== null && !showingUnit;

  const scope: "public" | "class" = classroomId === null ? "public" : "class";

  const loadClasses = useCallback(async () => {
    try {
      const list = await api.getStudentClasses();
      setClasses(list);
    } catch {
      // Ignore if unauthenticated or classes unavailable.
    }
  }, [api]);

  const loadProblems = useCallback(
    async (targetGrade: number | string | null, targetCategory: string | null) => {
      const request = ++problemRequest.current;
      setLoading(true);
      setError(false);
      try {
        const items = new Map<number, ProblemListItem>();
        for (let page = 1; ; page += 1) {
          const res = await api.getProblems({
            scope,
            language: problemLanguage,
            classroom: classroomId,
            grade: targetGrade,
            category: targetCategory,
            page,
          });
          if (request !== problemRequest.current) return;
          const previousSize = items.size;
          for (const problem of res.results) items.set(problem.id, problem);
          if (!res.next || items.size === previousSize) break;
        }
        setProblems([...items.values()]);
      } catch {
        if (request === problemRequest.current) {
          setError(true);
        }
      } finally {
        if (request === problemRequest.current) setLoading(false);
      }
    },
    [api, scope, classroomId, problemLanguage],
  );

  const loadCatalog = useCallback(
    async (silent = false) => {
      if (catalogRequest.current !== null) return;
      const request = Symbol();
      catalogRequest.current = request;
      if (!silent) {
        setLoading(true);
        setError(false);
      }
      try {
        const res = await api.getProblemCatalog({
          scope,
          language: problemLanguage,
          classroom: classroomId,
        });
        if (catalogRequest.current === request) setCatalog(res);
      } catch {
        if (!silent && catalogRequest.current === request) {
          setError(true);
        }
      } finally {
        if (catalogRequest.current === request) {
          catalogRequest.current = null;
          if (!silent) setLoading(false);
        }
      }
    },
    [api, scope, classroomId, problemLanguage],
  );

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    lastRevisionRef.current = undefined;
    setRecent(null);
    setSelectedGrade(null);
    setSelectedCategory(null);
    setProblems(null);
    setCatalog(null);
    void loadCatalog(false);
    return () => {
      problemRequest.current += 1;
      catalogRequest.current = null;
    };
  }, [loadCatalog]);

  useEffect(() => {
    if (!catalog) return;
    const previousRevision = lastRevisionRef.current;
    lastRevisionRef.current = catalog.revision;
    if (previousRevision !== catalog.revision) setRecent(null);
    if (previousRevision !== undefined && previousRevision !== catalog.revision && showingUnit) {
      void loadProblems(gradeFilter(selectedGrade), selectedCategory);
    }
  }, [catalog, loadProblems, selectedGrade, selectedCategory, showingUnit]);

  useEffect(() => {
    if (active && showingGradeUnits) gradeHeading.current?.focus();
  }, [active, showingGradeUnits, selectedGrade]);

  useEffect(() => {
    if (active && showingUnit && hasProblems) listHeading.current?.focus();
  }, [active, showingUnit, selectedCategory, selectedGrade, hasProblems]);

  useEffect(() => {
    const returned = active && !previouslyActive.current;
    previouslyActive.current = active;
    if (!active || !catalogReady) return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible") {
        void loadCatalog(true);
      }
    };
    if (returned) refreshVisible();
    const timer = window.setInterval(refreshVisible, 60_000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [active, catalogReady, loadCatalog]);

  const approvedClasses = classes.filter((c) => c.status === "approved");
  const pendingClasses = classes.filter((c) => c.status === "pending");

  const grades: CatalogGrade[] = catalog?.grades ?? [];
  const totalCatalogProblems = grades.reduce((sum, g) => sum + g.count, 0);
  const goalDone = catalog?.goal?.completed_ids?.length ?? 0;
  const goalTarget = catalog?.goal?.target ?? 5;

  const gradeLabel = (g: number | string | null) => {
    if (g === "__ALL__") return translateStudent(locale, "allGrades");
    if (g === null || g === "" || g === "__OTHER__") return translateStudent(locale, "otherLevel");
    return translateStudent(locale, "gradeCard", { grade: g });
  };

  const categoryLabel = (key: string, grade = selectedGrade) => {
    const unit = /^unit:([12]):(\d+):(.*)$/.exec(key);
    if (!unit) return unitTitle(key.replace(/^unit:other:/, ""), locale) || translateStudent(locale, "otherCategory");
    const [, semester, number, topic] = unit;
    return locale === "ko"
      ? gradeLabel(grade) + " " + semester + "학기 · " + number + "단원 · " + topic
      : gradeLabel(grade) + " · " + semester + " семестр · " + number + " · " + unitTitle(topic, locale);
  };

  const apiGrade = gradeFilter(selectedGrade);
  const routeGrades =
    selectedGrade === "__ALL__"
      ? grades
      : selectedGrade !== null
        ? grades.filter((grade) => gradeKey(grade.grade) === selectedGrade)
        : [];
  const stops = routeGrades.flatMap((grade) => {
    const key = gradeKey(grade.grade);
    return (grade.units ?? grade.categories).map((category) => ({
      id: JSON.stringify([key, category.key]),
      grade: key,
      category: category.key,
      title: selectedGrade === "__ALL__" && !/^unit:[12]:/.test(category.key)
        ? `${gradeLabel(key)} · ${categoryLabel(category.key, key)}`
        : categoryLabel(category.key, key),
      count: translateStudent(locale, "problemCount", { count: category.count }),
    }));
  });

  const openGrade = (grade: string) => {
    problemRequest.current += 1;
    setSelectedGrade(grade);
    setSelectedCategory(null);
    setProblems(null);
    setLoading(false);
    setError(false);
  };

  const resetToGrades = () => {
    problemRequest.current += 1;
    setSelectedCategory(null);
    setSelectedGrade(null);
    setProblems(null);
    setLoading(false);
    setError(false);
  };

  const openCategory = (id: string) => {
    const unit = stops.find((stop) => stop.id === id);
    if (!unit) return;
    setSelectedGrade(unit.grade);
    setSelectedCategory(unit.category);
    setProblems(null);
    void loadProblems(gradeFilter(unit.grade), unit.category);
  };

  const groups = useMemo(() => groupPracticeTypes(problems ?? [], locale), [locale, problems]);
  const completed = new Set((catalog?.goal?.completed_ids ?? []).map(String));

  const startGroup = (group: PracticeTypeGroup, tutorId?: string) => {
    const list = groups.flatMap((stage) => stage.problems);
    const problem = group.problems.find((item) => !completed.has(String(item.id))) ?? group.problems[0];
    const context: PracticeSessionContext = {
      problemId: problem.id,
      list,
      index: list.findIndex((item) => item.id === problem.id),
      page: 1,
      totalCount: list.length,
      scope,
      classroomId,
      grade: apiGrade,
      category: selectedCategory,
      goalDone,
      goalTarget,
      stages: groups.map(({ id, count, title }) => ({ id, count, title })),
      tutorId,
    };
    setRecent(context);
    onOpenProblem(context);
  };

  const atHome = !showingGradeUnits && !showingUnit;
  // Only resume within the current catalog and classroom. Never infer a unit from the daily total.
  const resumeIndex = recent?.list.findIndex((item, index) =>
    index >= recent.index && !completed.has(String(item.id))) ?? -1;
  const canResume = recent && recent.classroomId === classroomId && resumeIndex >= 0;
  return (
    <div className="student-section">
      {atHome && (
        <div className="learning-home">
          <h1>{locale === "ko" ? <>오늘의<br />수학</> : <>Математика<br />сьогодні</>}</h1>
          <div className="learning-portraits" aria-hidden="true" />
          {catalog && !error && (
            <PracticeGoalCard done={goalDone} target={goalTarget} locale={locale} />
          )}
          {totalCatalogProblems > 0 && !error && (
            <button type="button" className="student-btn primary learning-start" onClick={() => {
              if (canResume) {
                onOpenProblem({ ...recent, index: resumeIndex, problemId: recent.list[resumeIndex].id, goalDone, goalTarget });
                return;
              }
              levelHeading.current?.focus({ preventScroll: true });
              levelHeading.current?.scrollIntoView?.({ block: "start" });
            }}>{canResume ? (locale === "ko" ? "이어 풀기" : "Продовжити") : translateStudent(locale, "chooseLevel")}</button>
          )}
        </div>
      )}
      <div className="student-intro-card student-library-intro">
        <h2>{translateStudent(locale, approvedClasses.length > 0 ? "library" : "publicTab")}</h2>
        {scope === "public" && <p>{translateStudent(locale, "libraryWelcome")}</p>}
        {approvedClasses.length > 0 && (
          <div className="student-chip-row" role="group" aria-label={translateStudent(locale, "library")}>
            <button
              type="button"
              className={`student-chip${classroomId === null ? " active" : ""}`}
              aria-pressed={classroomId === null}
              onClick={() => setClassroomId(null)}
            >
              {translateStudent(locale, "publicProblems")}
            </button>
            {approvedClasses.map((cls) => (
              <button
                key={cls.id}
                type="button"
                className={`student-chip${classroomId === cls.id ? " active" : ""}`}
                aria-pressed={classroomId === cls.id}
                onClick={() => setClassroomId(cls.id)}
              >
                {cls.name} · {cls.teacher_name}
              </button>
            ))}
          </div>
        )}
        {pendingClasses.length > 0 && (
          <p className="student-muted">
            {translateStudent(locale, "classPending")}: {pendingClasses.map((c) => c.name).join(", ")}
          </p>
        )}
      </div>

      {!atHome && catalog && !error && (
        <PracticeGoalCard done={goalDone} target={goalTarget} locale={locale} />
      )}

      {!showingGradeUnits && !showingUnit ? (
        <h2 ref={levelHeading} tabIndex={-1} className="student-path-heading">{translateStudent(locale, "chooseLevel")}</h2>
      ) : (
        <div className="student-breadcrumb">
          <button type="button" className="student-link-btn" onClick={resetToGrades}>
            {translateStudent(locale, "chooseLevel")}
          </button>
          {selectedGrade !== null && (
            <>
              <span aria-hidden="true"> / </span>
              {showingUnit ? (
                <button
                  type="button"
                  className="student-link-btn"
                  onClick={() => openGrade(selectedGrade)}
                >
                  {gradeLabel(selectedGrade)}
                </button>
              ) : (
                <span>{gradeLabel(selectedGrade)}</span>
              )}
            </>
          )}
        </div>
      )}

      {error && (
        <div className="student-alert error" role="alert">
          {translateStudent(locale, "problemListLoadFailed")}
          <button type="button" className="student-btn small"
            onClick={() => void (showingUnit ? loadProblems(apiGrade, selectedCategory) : loadCatalog(false))}>
            {translateStudent(locale, "retry")}
          </button>
        </div>
      )}

      {loading && !catalog && <ListSkeleton count={4} label={translateStudent(locale, "loading")} />}

      {!loading && !error && catalog && totalCatalogProblems === 0 && (
        <div className="student-empty">{translateStudent(locale, "libraryEmpty")}</div>
      )}

      {!showingGradeUnits && !showingUnit && totalCatalogProblems > 0 && (
        <GradeCards cards={[
          {
            key: "__ALL__", mark: "∑", title: translateStudent(locale, "allGrades"),
            count: translateStudent(locale, "problemCount", { count: totalCatalogProblems }),
          },
          ...grades.map((grade) => ({
            key: gradeKey(grade.grade), mark: String(grade.grade || "·"), title: gradeLabel(grade.grade),
            count: translateStudent(locale, "problemCount", { count: grade.count }),
          })),
        ]} onOpen={(grade) => openGrade(grade)} />
      )}

      {showingGradeUnits && selectedGrade !== null && (
        <div className="student-problem-list-wrap">
          <div className="student-toolbar-row">
            <button
              type="button"
              className="student-btn"
              data-testid="back-to-grades-btn"
              onClick={resetToGrades}
            >
              ← {locale === "ko" ? "학년 고르기로" : "До вибору класу"}
            </button>
          </div>
          <h2 ref={gradeHeading} tabIndex={-1} className="student-path-heading">
            {gradeLabel(selectedGrade)}
          </h2>
          <UnitLearningRoute
            stops={stops}
            emptyLabel={translateStudent(locale, "libraryEmpty")}
            instructions={locale === "ko" ? "표시를 단원까지 끌어 놓거나 단원 카드를 누르세요." : "Перетягніть позначку до розділу або виберіть його картку."}
            markerLabel={locale === "ko" ? "단원 선택 표시" : "Позначка вибору розділу"}
            onSelect={openCategory}
          />
        </div>
      )}

      {showingUnit && loading && !problems && <ListSkeleton count={4} label={translateStudent(locale, "loading")} />}

      {showingUnit && problems && (
        <div className="student-problem-list-wrap">
          <div className="student-toolbar-row">
            <button
              type="button"
              className="student-btn"
              data-testid="back-to-units-btn"
              onClick={() => (selectedGrade !== null ? openGrade(selectedGrade) : resetToGrades())}
            >
              ← {selectedGrade !== null
                ? locale === "ko"
                  ? `${gradeLabel(selectedGrade)} 단원으로`
                  : `До розділів (${gradeLabel(selectedGrade)})`
                : locale === "ko"
                  ? "학년 고르기로"
                  : "До вибору класу"}
            </button>
          </div>
          <h2 ref={listHeading} tabIndex={-1} className="student-path-heading">
            {categoryLabel(selectedCategory ?? "")}
          </h2>
          {groups.length
            ? <PracticeTypeFlow key={selectedCategory} groups={groups} completed={completed} locale={locale} onStart={startGroup} />
            : <div className="student-empty">{translateStudent(locale, "libraryEmpty")}</div>}
        </div>
      )}
    </div>
  );
};
