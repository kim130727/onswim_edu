import React, { useCallback, useEffect, useRef, useState } from "react";
import { translateStudent, type StudentLocale } from "@modu/student-renderer";
import { GradeCards, GradeLightbox } from "../components/GradeLightbox";
import { UnitLearningRoute } from "../components/UnitLearningRoute";
import { PracticeGoalCard } from "../components/PracticeGoalCard";
import { ListSkeleton } from "../components/LoadingSkeleton";
import type {
  CatalogGrade,
  PaginatedProblemsResponse,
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
  api: StudentApiClient;
  locale: StudentLocale;
  active: boolean;
  onOpenProblem: (ctx: {
    problemId: number;
    list: ProblemListItem[];
    index: number;
    page: number;
    totalCount: number;
    scope: "public" | "class";
    classroomId: number | null;
    grade: number | string | null;
    category: string | null;
    goalDone: number;
    goalTarget: number;
  }) => void;
}

export const ProblemLibraryScreen: React.FC<ProblemLibraryScreenProps> = ({
  api,
  locale,
  active,
  onOpenProblem,
}) => {
  const [classes, setClasses] = useState<StudentClassroom[]>([]);
  const [classroomId, setClassroomId] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<ProblemCatalogResponse | null>(null);
  const [step, setStep] = useState<0 | 2>(0);
  const [selectedGrade, setSelectedGrade] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [route, setRoute] = useState<{ grade: string; trigger: HTMLButtonElement } | null>(null);
  const [page, setPage] = useState(1);
  const [problemPage, setProblemPage] = useState<PaginatedProblemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const lastRevisionRef = useRef<string>("");
  const problemRequest = useRef(0);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const hasProblemPage = problemPage !== null;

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
    async (targetGrade: number | string | null, targetCategory: string | null, targetPage: number) => {
      const request = ++problemRequest.current;
      setLoading(true);
      setError("");
      try {
        const res = await api.getProblems({
          scope,
          language: locale,
          classroom: classroomId,
          grade: targetGrade,
          category: targetCategory,
          page: targetPage,
        });
        if (request === problemRequest.current) setProblemPage(res);
      } catch (err) {
        if (request === problemRequest.current) setError(String(err));
      } finally {
        if (request === problemRequest.current) setLoading(false);
      }
    },
    [api, scope, locale, classroomId],
  );

  const loadCatalog = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await api.getProblemCatalog({
          scope,
          language: locale,
          classroom: classroomId,
        });
        const prevRev = lastRevisionRef.current;
        lastRevisionRef.current = res.revision;
        setCatalog(res);
        if (silent && prevRev && prevRev !== res.revision && step === 2) {
          void loadProblems(gradeFilter(selectedGrade), selectedCategory, page);
        }
      } catch (err) {
        if (!silent) setError(String(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [api, scope, locale, classroomId, step, selectedGrade, selectedCategory, page, loadProblems],
  );

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    problemRequest.current += 1;
    setStep(0);
    setRoute(null);
    setSelectedGrade(null);
    setSelectedCategory(null);
    setPage(1);
    setProblemPage(null);
    void loadCatalog(false);
  }, [locale, classroomId]);

  useEffect(() => {
    if (step === 2 && hasProblemPage) listHeading.current?.focus();
  }, [step, selectedCategory, selectedGrade, hasProblemPage]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadCatalog(true);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [active, loadCatalog]);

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
    if (!unit) return key.replace(/^unit:other:/, "") || translateStudent(locale, "otherCategory");
    const [, semester, number, topic] = unit;
    return locale === "ko"
      ? gradeLabel(grade) + " " + semester + "학기 · " + number + "단원 · " + topic
      : gradeLabel(grade) + " · " + semester + " семестр · " + number + " · " + topic;
  };

  const apiGrade = gradeFilter(selectedGrade);
  const routeGrades = route?.grade === "__ALL__" ? grades : grades.filter((grade) => gradeKey(grade.grade) === route?.grade);
  const stops = routeGrades.flatMap((grade) => {
    const key = gradeKey(grade.grade);
    return (grade.units ?? grade.categories).map((category) => ({
      id: JSON.stringify([key, category.key]),
      grade: key,
      category: category.key,
      title: route?.grade === "__ALL__" && !/^unit:[12]:/.test(category.key)
        ? `${gradeLabel(key)} · ${categoryLabel(category.key, key)}`
        : categoryLabel(category.key, key),
      count: translateStudent(locale, "problemCount", { count: category.count }),
    }));
  });

  const openCategory = (id: string) => {
    const unit = stops.find((stop) => stop.id === id);
    if (!unit) return;
    setRoute(null);
    setSelectedGrade(unit.grade);
    setSelectedCategory(unit.category);
    setProblemPage(null);
    setStep(2);
    setPage(1);
    void loadProblems(gradeFilter(unit.grade), unit.category, 1);
  };

  return (
    <div className="student-section">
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

      {catalog && !error && (
        <PracticeGoalCard done={goalDone} target={goalTarget} locale={locale} />
      )}

      {step === 0 ? (
        <h2 className="student-path-heading">{translateStudent(locale, "chooseLevel")}</h2>
      ) : (
        <div className="student-breadcrumb">
          <button type="button" className="student-link-btn" onClick={() => {
            problemRequest.current += 1;
            setStep(0);
            setLoading(false);
            setError("");
          }}>
            {translateStudent(locale, "chooseLevel")}
          </button>
          {selectedGrade !== null && (
            <>
              <span aria-hidden="true"> / </span>
              <button
                type="button"
                className="student-link-btn"
                aria-haspopup="dialog"
                onClick={(event) => setRoute({ grade: selectedGrade, trigger: event.currentTarget })}
              >
                {gradeLabel(selectedGrade)}
              </button>
            </>
          )}
        </div>
      )}

      {error && (
        <div className="student-alert error" role="alert">
          {error}
          <button type="button" className="student-btn small"
            onClick={() => void (step === 2 ? loadProblems(apiGrade, selectedCategory, page) : loadCatalog(false))}>
            {translateStudent(locale, "retry")}
          </button>
        </div>
      )}

      {loading && !catalog && <ListSkeleton count={4} label={translateStudent(locale, "loading")} />}

      {!loading && !error && catalog && totalCatalogProblems === 0 && (
        <div className="student-empty">{translateStudent(locale, "libraryEmpty")}</div>
      )}

      {step === 0 && totalCatalogProblems > 0 && (
        <GradeCards cards={[
          {
            key: "__ALL__", mark: "∑", title: translateStudent(locale, "allGrades"),
            count: translateStudent(locale, "problemCount", { count: totalCatalogProblems }),
          },
          ...grades.map((grade) => ({
            key: gradeKey(grade.grade), mark: String(grade.grade || "·"), title: gradeLabel(grade.grade),
            count: translateStudent(locale, "problemCount", { count: grade.count }),
          })),
        ]} onOpen={(grade, trigger) => setRoute({ grade, trigger })} />
      )}

      {route && (
        <GradeLightbox title={gradeLabel(route.grade)} trigger={route.trigger} onClose={() => setRoute(null)}
          closeLabel={locale === "ko" ? "단원 경로 닫기" : "Закрити маршрут"}>
          <UnitLearningRoute stops={stops} emptyLabel={translateStudent(locale, "libraryEmpty")}
            instructions={locale === "ko" ? "표시를 단원까지 끌어 놓거나 단원 카드를 누르세요." : "Перетягніть позначку до розділу або виберіть його картку."}
            markerLabel={locale === "ko" ? "단원 선택 표시" : "Позначка вибору розділу"}
            onSelect={openCategory} />
        </GradeLightbox>
      )}

      {step === 2 && loading && !problemPage && <ListSkeleton count={4} label={translateStudent(locale, "loading")} />}

      {step === 2 && problemPage && (
        <div className="student-problem-list-wrap">
          <h2 ref={listHeading} tabIndex={-1} className="student-path-heading">
            {categoryLabel(selectedCategory ?? "")}
          </h2>
          {problemPage.results.length === 0 ? (
            <div className="student-empty">{translateStudent(locale, "libraryEmpty")}</div>
          ) : (
            <>
              <div className="student-list-actions">
                <button
                  type="button"
                  className="student-btn primary"
                  onClick={() =>
                    onOpenProblem({
                      problemId: problemPage.results[0].id,
                      list: problemPage.results,
                      index: 0,
                      page,
                      totalCount: problemPage.count,
                      scope,
                      classroomId,
                      grade: apiGrade,
                      category: selectedCategory,
                      goalDone,
                      goalTarget,
                    })
                  }
                >
                  {translateStudent(locale, "startLearning")}
                </button>
                <span className="student-muted">
                  {translateStudent(locale, "problemCount", { count: problemPage.count })}
                </span>
              </div>

              <div className="student-problem-cards">
                {problemPage.results.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className="student-problem-row"
                    onClick={() =>
                      onOpenProblem({
                        problemId: item.id,
                        list: problemPage.results,
                        index: idx,
                        page,
                        totalCount: problemPage.count,
                        scope,
                        classroomId,
                        grade: apiGrade,
                        category: selectedCategory,
                        goalDone,
                        goalTarget,
                      })
                    }
                  >
                    <span className="student-problem-num">{(page - 1) * 50 + idx + 1}</span>
                    <span className="student-problem-title">{item.title || item.problem_id || `#${item.id}`}</span>
                    {item.owner_name && <span className="student-muted">{item.owner_name}</span>}
                  </button>
                ))}
              </div>

              {(problemPage.previous || problemPage.next) && (
                <div className="student-pagination">
                  <button
                    type="button"
                    className="student-btn"
                    disabled={!problemPage.previous}
                    onClick={() => {
                      const prevPage = Math.max(1, page - 1);
                      setPage(prevPage);
                      void loadProblems(apiGrade, selectedCategory, prevPage);
                    }}
                  >
                    {translateStudent(locale, "previousPage")}
                  </button>
                  <button
                    type="button"
                    className="student-btn"
                    disabled={!problemPage.next}
                    onClick={() => {
                      const nextPage = page + 1;
                      setPage(nextPage);
                      void loadProblems(apiGrade, selectedCategory, nextPage);
                    }}
                  >
                    {translateStudent(locale, "nextPage")}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
